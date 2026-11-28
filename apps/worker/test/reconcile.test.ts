import { describe, expect, it } from 'vitest';
import { createStub, seedInvoiceV1, uploadInvoiceV2, useHarness, valuesOf, versionRow, waitFor } from './helpers.js';

const h = useHarness('reconcile');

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
});
