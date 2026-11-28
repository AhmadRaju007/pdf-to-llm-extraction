import { describe, expect, it } from 'vitest';
import { createStub, deferred, runsOf, seedInvoiceV1, useHarness, valuesOf, versionRow, waitFor } from './helpers.js';

const h = useHarness('extraction');

describe('happy path and idempotence', () => {
  it('extracts invoice v1: 5 values with exact evidence, one run, text and parser stored', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const stub = createStub();
    const rt = h.runtime({ extractor: stub });

    expect(await rt.processVersion(id)).toBe('extracted');

    const v = await versionRow(h.prisma, id);
    expect(v.status).toBe('extracted');
    expect(v.attempt).toBe(1);
    expect(v.leaseExpiresAt).toBeNull();
    expect(v.extractedAt).not.toBeNull();
    expect(v.parsedText).toContain('Invoice Number: INV-2025-0847');
    expect(v.parser).toMatch(/^unpdf@/);
    expect(Array.isArray(v.warnings)).toBe(true);

    const values = await valuesOf(h.prisma, id);
    expect(values.map((x) => x.field).toSorted()).toEqual(
      ['due_date', 'invoice_number', 'issue_date', 'total_amount', 'vendor_name'],
    );
    for (const value of values) {
      expect(value.gapReasonCode).toBeNull();
      expect(value.evidenceStart).not.toBeNull();
      expect(v.parsedText?.slice(value.evidenceStart ?? 0, value.evidenceEnd ?? 0)).toBe(value.evidence);
      expect(value.previousValueId).toBeNull();
      expect(value.changeReason).toBeNull();
    }
    expect(values.find((x) => x.field === 'total_amount')?.value).toBe('5230.29');

    const runs = await runsOf(h.prisma, id);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ attempt: 1, provider: 'fake', model: 'stub-model', errorCode: null });
    expect(runs[0]?.finishedAt).not.toBeNull();
    expect(runs[0]?.durationMs).not.toBeNull();
    expect(runs[0]?.request).not.toBeNull();
    expect(runs[0]?.rawResponse).not.toBeNull();
    expect(stub.calls[0]?.label).toBe('invoice-001');
    expect(stub.calls[0]?.text).toBe(v.parsedText);
  });

  it('the same version processed twice at once, then again, is claimed exactly once', async () => {
    const id = await seedInvoiceV1(h.prisma);
    const gate = deferred();
    const stub = createStub({ onCall: () => gate.promise });
    const rt = h.runtime({ extractor: stub });

    // Either call may win the claim; the other must do nothing.
    const both = Promise.all([rt.processVersion(id), rt.processVersion(id)]);
    await waitFor(() => stub.calls.length === 1, 'the winner to call the model');
    gate.resolve();
    expect((await both).toSorted()).toEqual(['extracted', 'skipped']);
    expect(await rt.processVersion(id)).toBe('skipped');

    expect(stub.calls).toHaveLength(1);
    const v = await versionRow(h.prisma, id);
    expect(v.attempt).toBe(1);
    expect(await valuesOf(h.prisma, id)).toHaveLength(5);
    expect(await runsOf(h.prisma, id)).toHaveLength(1);
  });
});
