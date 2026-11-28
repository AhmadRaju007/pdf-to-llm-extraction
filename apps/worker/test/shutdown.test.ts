import { EXTRACTION_QUEUE, extractionJobId } from '@lomi/core';
import { Queue } from 'bullmq';
import { describe, expect, it } from 'vitest';
import { createStub, runsOf, seedInvoiceV1, untilAborted, useHarness, valuesOf, versionRow, waitFor } from './helpers.js';

const h = useHarness('shutdown');

describe('shutdown', () => {
  it('stop() during an in-flight job releases the version to queued with the same attempt', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub({ onCall: (_n, req) => untilAborted(req.signal) });
    const rt = h.runtime({ extractor: stub });
    await rt.start();
    await waitFor(() => stub.calls.length === 1, 'the model call');

    await rt.stop();

    const v = await versionRow(h.prisma, id);
    expect(v).toMatchObject({ status: 'queued', attempt: 1, errorCode: 'worker_shutdown' });
    expect(v.leaseExpiresAt).toBeNull();
    const runs = await runsOf(h.prisma, id);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ attempt: 1, errorCode: 'worker_shutdown' });
    expect(runs[0]?.finishedAt).not.toBeNull();
    // The prompt written before the call survives a shutdown that got no response.
    expect(JSON.stringify(runs[0]?.request)).toContain('Invoice Number: INV-2025-0847');
    expect(runs[0]?.rawResponse).toBeNull();
    expect(await valuesOf(h.prisma, id)).toHaveLength(0);

    // A wake-up job for the next claim is waiting in Redis.
    const queue = new Queue(EXTRACTION_QUEUE, { connection: h.redis.duplicate(), prefix: h.prefix });
    try {
      expect(await queue.getJob(extractionJobId(id, 1))).toBeTruthy();
    } finally {
      await queue.close();
    }

    // The next worker finishes it as attempt 2.
    await h.runtime({ extractor: createStub() }).start();
    await waitFor(async () => (await versionRow(h.prisma, id)).status === 'extracted', 'the next worker to extract');
    expect((await versionRow(h.prisma, id)).attempt).toBe(2);
  });

  it('stop() during the last allowed attempt fails the version with attempts_exhausted instead of leaving it queued', async () => {
    const id = await seedInvoiceV1(h.prisma);
    await h.prisma.$executeRaw`UPDATE document_versions SET attempt_limit = 1 WHERE id = ${id}::uuid`;
    const stub = createStub({ onCall: (_n, req) => untilAborted(req.signal) });
    const rt = h.runtime({ extractor: stub });
    await rt.start();
    await waitFor(() => stub.calls.length === 1, 'the model call');

    await rt.stop();

    const v = await versionRow(h.prisma, id);
    expect(v.status).toBe('failed');
    expect(v.errorCode).toBe('attempts_exhausted');
    expect(v.errorMessage).toContain('worker_shutdown');
    expect(v.errorMessage).toBe(
      'Extraction failed after 1 attempt. Last error (worker_shutdown): The worker was shut down while extracting this version. Use Retry to try again.',
    );
    expect(v.errorMessage).not.toContain('queued again automatically');
    expect(v.leaseExpiresAt).toBeNull();
    expect(v.attempt).toBe(1);
    const runs = await runsOf(h.prisma, id);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ attempt: 1, errorCode: 'worker_shutdown' });
    expect(runs[0]?.finishedAt).not.toBeNull();
    expect(JSON.stringify(runs[0]?.request)).toContain('Invoice Number: INV-2025-0847');
  });
});
