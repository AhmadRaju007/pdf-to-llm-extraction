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
});
