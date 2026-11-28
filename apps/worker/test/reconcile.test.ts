import { mkdtemp, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Queue } from 'bullmq';
import { EXTRACTION_QUEUE, extractionJobId } from '@lomi/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureLogger, createStub, seedInvoiceV1, uploadInvoiceV2, useHarness, valuesOf, versionRow, waitFor } from './helpers.js';

const h = useHarness('reconcile');

afterEach(() => vi.restoreAllMocks());

async function seedQueuedVersions(count: number): Promise<string[]> {
  const ids: string[] = [];
  for (let index = 0; index < count; index++) {
    const document = await h.prisma.document.create({
      data: { id: `doc-batch-${index}`, type: 'invoice', title: `Batch ${index}`, currentVersion: 1 },
    });
    const version = await h.prisma.documentVersion.create({
      data: {
        documentId: document.id,
        version: 1,
        fileName: 'batch.pdf',
        fileBytes: Buffer.from('x'),
        fileSha256: `sha-${index}`,
        byteSize: 1,
        createdAt: new Date(Date.UTC(2025, 0, 1, 0, 0, index)),
      },
    });
    ids.push(version.id);
  }
  return ids;
}

describe('reconciler', () => {
  it('flushing Redis is harmless: reconcileOnce re-adds the queued rows and they extract', async () => {
    const stub = createStub();
    const rt = h.runtime({ extractor: stub, sweepIntervalMs: 60_000 });
    await rt.start(); // nothing queued yet

    const v1 = await seedInvoiceV1(h.prisma); // queued in Postgres, no job anywhere
    await h.redis.flushdb(); // Redis loses everything
    await rt.reconcileOnce();
    await waitFor(async () => (await versionRow(h.prisma, v1)).status === 'extracted', 'v1 to extract');
    expect(await valuesOf(h.prisma, v1)).toHaveLength(5);

    const v2 = await uploadInvoiceV2(h.prisma);
    await h.redis.flushdb();
    await rt.reconcileOnce();
    await rt.reconcileOnce(); // the same job id twice is a no-op
    await waitFor(async () => (await versionRow(h.prisma, v2)).status === 'extracted', 'v2 to extract');
    expect(stub.calls).toHaveLength(2);
    expect((await versionRow(h.prisma, v2)).attempt).toBe(1);
  });

  it('reconciles in pages of the batch size, oldest first, and the pass terminates', async () => {
    const ids = await seedQueuedVersions(5);
    const enqueued: string[] = [];
    const originalAdd = Queue.prototype.add;
    vi.spyOn(Queue.prototype, 'add').mockImplementation(function (this: Queue, ...args: Parameters<Queue['add']>) {
      enqueued.push((args[1] as { versionId: string }).versionId);
      return originalAdd.apply(this, args);
    } as typeof Queue.prototype.add);

    const rt = h.runtime({ extractor: createStub(), reconcileBatchSize: 2 });
    await rt.reconcileOnce();

    expect(enqueued).toEqual(ids);
    const connection = h.redis.duplicate();
    const queue = new Queue(EXTRACTION_QUEUE, { connection, prefix: h.prefix });
    for (const id of ids) {
      expect(await queue.getJob(extractionJobId(id, 0))).toBeTruthy();
    }
    await queue.close();
    await connection.quit();
  });

  it('rows that share a microsecond created_at are each paged once and the pass terminates', async () => {
    const ids = await seedQueuedVersions(5);
    await h.prisma.$executeRaw`
      UPDATE document_versions SET created_at = '2025-01-01 00:00:00.123456+00' WHERE file_name = 'batch.pdf'
    `;
    const enqueued: string[] = [];
    const originalAdd = Queue.prototype.add;
    vi.spyOn(Queue.prototype, 'add').mockImplementation(function (this: Queue, ...args: Parameters<Queue['add']>) {
      enqueued.push((args[1] as { versionId: string }).versionId);
      if (enqueued.length > 20) throw new Error('reconcile keeps re-reading the same page');
      return originalAdd.apply(this, args);
    } as typeof Queue.prototype.add);

    const rt = h.runtime({ extractor: createStub(), reconcileBatchSize: 2 });
    await rt.reconcileOnce();

    expect(enqueued).toEqual(ids.toSorted());
  });

  it('a reconcile pass writes a heartbeat file that a healthcheck can stat', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'lomi-heartbeat-'));
    const heartbeatFile = join(dir, 'beat');
    const rt = h.runtime({ extractor: createStub(), sweepIntervalMs: 60_000, heartbeatFile });
    await rt.start();

    const info = await stat(heartbeatFile);
    expect(Date.now() - info.mtimeMs).toBeLessThan(5_000);
  });

  it('a heartbeat file that cannot be written is a warning, never a crash', async () => {
    const captured = captureLogger();
    const rt = h.runtime({
      extractor: createStub(),
      sweepIntervalMs: 60_000,
      heartbeatFile: '/nonexistent-dir/deeper/beat',
      log: captured.log,
    });
    await rt.start();
    expect(captured.lines().some((line) => line.level === 'warn' && line.msg === 'heartbeat file not written')).toBe(
      true,
    );
  });
});
