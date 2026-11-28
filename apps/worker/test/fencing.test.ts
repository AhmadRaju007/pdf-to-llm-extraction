import { sweepExpiredLeases } from '@lomi/db';
import { describe, expect, it } from 'vitest';
import {
  createStub,
  deferred,
  runsOf,
  seedInvoiceV1,
  untilAborted,
  uploadInvoiceV2,
  useHarness,
  valuesOf,
  versionRow,
  waitFor,
} from './helpers.js';

const h = useHarness('fencing');

describe('fencing', () => {
  it('a stale commit is rejected: the old worker writes no values and changes nothing', async () => {
    const id = await seedInvoiceV1(h.prisma);

    // Worker A never heartbeats during this test and ignores its signal, so only the commit fence can stop it.
    const gateA = deferred();
    const stubA = createStub({ onCall: () => gateA.promise });
    const a = h.runtime({ extractor: stubA, heartbeatMs: 60_000, leaseSeconds: 30 });
    const aDone = a.processVersion(id);
    await waitFor(() => stubA.calls.length === 1, 'worker A to call the model');

    // The lease expires and the sweep queues the version again.
    await h.prisma.$executeRaw`UPDATE document_versions SET lease_expires_at = now() - interval '1 second' WHERE id = ${id}::uuid`;
    const swept = await sweepExpiredLeases(h.prisma);
    expect(swept).toEqual([{ id, documentId: expect.any(String), attempt: 1, status: 'queued', fromStatus: 'extracting' }]);

    // Worker B claims attempt 2 and is still working.
    const gateB = deferred();
    const stubB = createStub({ onCall: () => gateB.promise });
    const b = h.runtime({ extractor: stubB, heartbeatMs: 60_000, leaseSeconds: 30 });
    const bDone = b.processVersion(id);
    await waitFor(() => stubB.calls.length === 1, 'worker B to call the model');

    // A finally answers: its commit must be refused.
    gateA.resolve();
    expect(await aDone).toBe('abandoned');
    const mid = await versionRow(h.prisma, id);
    expect(mid.status).toBe('extracting');
    expect(mid.attempt).toBe(2);
    expect(await valuesOf(h.prisma, id)).toHaveLength(0);

    gateB.resolve();
    expect(await bDone).toBe('extracted');
    expect(await valuesOf(h.prisma, id)).toHaveLength(5);
    const runs = await runsOf(h.prisma, id);
    expect(runs.map((r) => [r.attempt, r.errorCode])).toEqual([
      [1, 'lease_expired'],
      [2, null],
    ]);
  });

  it('a heartbeat that updates 0 rows aborts the in-flight model call and nothing more is written', async () => {
    const id = await seedInvoiceV1(h.prisma);
    let signal: AbortSignal | undefined;
    const stub = createStub({
      onCall: (_n, req) => {
        signal = req.signal;
        return untilAborted(req.signal);
      },
    });
    const rt = h.runtime({ extractor: stub, heartbeatMs: 150 });
    const done = rt.processVersion(id);
    await waitFor(() => stub.calls.length === 1, 'the model call');
    expect(signal?.aborted).toBe(false);

    // Somebody else took the row away (as the sweep would).
    await h.prisma.$executeRaw`UPDATE document_versions SET status = 'queued', lease_expires_at = NULL WHERE id = ${id}::uuid`;

    expect(await done).toBe('abandoned');
    expect(signal?.aborted).toBe(true);
    const v = await versionRow(h.prisma, id);
    expect(v.status).toBe('queued');
    expect(v.attempt).toBe(1);
    expect(await valuesOf(h.prisma, id)).toHaveLength(0);
  });

  it('a lease that was not renewed is recovered: queued again by the sweep and extracted by a fresh runtime', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const hung = createStub({ onCall: (_n, req) => untilAborted(req.signal) });
    const dead = h.runtime({ extractor: hung, leaseSeconds: 1, heartbeatMs: 300 });
    const deadDone = dead.processVersion(id);
    await waitFor(() => hung.calls.length === 1, 'the model call');

    await dead.crash(); // no more heartbeats, no release
    expect(await deadDone).toBe('abandoned');
    expect((await versionRow(h.prisma, id)).status).toBe('extracting');

    await waitFor(async () => {
      const rows = await h.prisma.$queryRaw<{ expired: boolean }[]>`
        SELECT lease_expires_at < now() AS expired FROM document_versions WHERE id = ${id}::uuid
      `;
      return rows[0]?.expired === true;
    }, 'the lease to expire');

    const fresh = h.runtime({ extractor: createStub() });
    await fresh.start(); // reconcile: sweep -> queued -> job -> extracted
    await waitFor(async () => (await versionRow(h.prisma, id)).status === 'extracted', 'extraction by the fresh runtime');

    const v = await versionRow(h.prisma, id);
    expect(v.attempt).toBe(2);
    const runs = await runsOf(h.prisma, id);
    expect(runs.map((r) => [r.attempt, r.errorCode])).toEqual([
      [1, 'lease_expired'],
      [2, null],
    ]);
    expect(await valuesOf(h.prisma, id)).toHaveLength(5);
  });

  it('supersede mid-run: v1 is not committed and stays superseded, v2 extracts', async () => {
    const v1 = await seedInvoiceV1(h.prisma);
    const gate = deferred();
    const stub = createStub({
      onCall: async (n, req) => {
        if (n === 1) {
          // Slow first call; gives up when the heartbeat notices the supersede.
          const aborted = untilAborted(req.signal);
          return Promise.race([aborted, gate.promise.then(() => undefined)]);
        }
      },
    });
    const rt = h.runtime({ extractor: stub, heartbeatMs: 150 });
    const v1Done = rt.processVersion(v1);
    await waitFor(() => stub.calls.length === 1, 'the v1 model call');

    const v2 = await uploadInvoiceV2(h.prisma);
    expect(await v1Done).toBe('abandoned');
    gate.resolve();

    const row1 = await versionRow(h.prisma, v1);
    expect(row1.status).toBe('superseded');
    expect(await valuesOf(h.prisma, v1)).toHaveLength(0);

    expect(await rt.processVersion(v2)).toBe('extracted');
    expect(await valuesOf(h.prisma, v2)).toHaveLength(5);
    expect((await versionRow(h.prisma, v1)).status).toBe('superseded');
  });

  it('even a model answer that arrives after supersede is refused by the commit fence', async () => {
    const v1 = await seedInvoiceV1(h.prisma);
    const gate = deferred();
    const stub = createStub({ onCall: () => gate.promise });
    const rt = h.runtime({ extractor: stub, heartbeatMs: 60_000, leaseSeconds: 30 });
    const done = rt.processVersion(v1);
    await waitFor(() => stub.calls.length === 1, 'the model call');
    await uploadInvoiceV2(h.prisma);
    gate.resolve();
    expect(await done).toBe('abandoned');
    expect((await versionRow(h.prisma, v1)).status).toBe('superseded');
    expect(await valuesOf(h.prisma, v1)).toHaveLength(0);
    // the fenced-out attempt closes its own run row, so nothing stays open forever
    const runs = await h.prisma.extractionRun.findMany({ where: { versionId: v1 } });
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ errorCode: 'version_superseded' });
    expect(runs[0]?.finishedAt).not.toBeNull();
  });
});

describe('interrupted runs keep their prompt', () => {
  it('a run closed as lease_expired after a crash has the request and a duration', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const hung = createStub({ onCall: (_n, req) => untilAborted(req.signal) });
    const dead = h.runtime({ extractor: hung, leaseSeconds: 1, heartbeatMs: 300 });
    const deadDone = dead.processVersion(id);
    await waitFor(() => hung.calls.length === 1, 'the model call');
    await dead.crash();
    expect(await deadDone).toBe('abandoned');

    await waitFor(async () => {
      const rows = await h.prisma.$queryRaw<{ expired: boolean }[]>`
        SELECT lease_expires_at < now() AS expired FROM document_versions WHERE id = ${id}::uuid
      `;
      return rows[0]?.expired === true;
    }, 'the lease to expire');
    await sweepExpiredLeases(h.prisma);

    const [run] = await runsOf(h.prisma, id);
    expect(run).toMatchObject({ attempt: 1, errorCode: 'lease_expired', provider: 'fake', model: 'stub-model' });
    expect(run?.finishedAt).not.toBeNull();
    expect(run?.durationMs).not.toBeNull();
    expect(run?.rawResponse).toBeNull();
    const request = run?.request as { provider: string; model: string; promptVersion: string; schemaName: string; system: string; user: string };
    expect(request).toMatchObject({ provider: 'fake', model: 'stub-model' });
    expect(request.user).toContain('Invoice Number: INV-2025-0847');
    expect(typeof request.system).toBe('string');
    expect(typeof request.schemaName).toBe('string');
    expect(typeof request.promptVersion).toBe('string');
  });
});
