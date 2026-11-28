import { reviewState, summariseProgress } from '@lomi/core';
import { describe, expect, it } from 'vitest';
import { createStub, seedInvoiceV1, uploadInvoiceV2, uploadInvoiceVersion, useHarness, valuesOf, versionRow } from './helpers.js';

const h = useHarness('carryover');

describe('carry-over end to end', () => {
  it('v2 keeps the 3 unchanged values as carried over and leaves 2 pending; v1 is untouched', async () => {
    const rt = h.runtime({ extractor: createStub() });
    const v1 = await seedInvoiceV1(h.prisma);
    expect(await rt.processVersion(v1)).toBe('extracted');

    const v1Values = await valuesOf(h.prisma, v1);
    for (const value of v1Values) {
      await h.prisma.review.create({ data: { valueId: value.id, decision: 'approved', note: `ok ${value.field}` } });
    }
    const v1Reviews = await h.prisma.review.findMany({ where: { value: { versionId: v1 } }, orderBy: { seq: 'asc' } });
    expect(v1Reviews).toHaveLength(5);

    const v2 = await uploadInvoiceV2(h.prisma);
    expect(await rt.processVersion(v2)).toBe('extracted');

    const v2Values = await valuesOf(h.prisma, v2);
    expect(v2Values).toHaveLength(5);
    const byField = new Map(v2Values.map((v) => [v.field, v]));
    const v1ByField = new Map(v1Values.map((v) => [v.field, v]));

    // Changed: pending, with history.
    for (const field of ['due_date', 'total_amount']) {
      const value = byField.get(field);
      expect(value?.changeReason).toBe('value_changed');
      expect(value?.previousValueId).toBe(v1ByField.get(field)?.id);
      const reviews = await h.prisma.review.findMany({ where: { valueId: value?.id ?? '' } });
      expect(reviews).toHaveLength(0);
    }
    expect(byField.get('due_date')?.value).toBe('2025-11-13');
    expect(byField.get('total_amount')?.value).toBe('6126.45');

    // Unchanged: carried over, review copied and pointing at the v1 review.
    const text = (await versionRow(h.prisma, v2)).parsedText ?? '';
    for (const field of ['invoice_number', 'issue_date', 'vendor_name']) {
      const value = byField.get(field);
      const prev = v1ByField.get(field);
      expect(value?.changeReason).toBeNull();
      expect(value?.previousValueId).toBe(prev?.id);
      expect(text.slice(value?.evidenceStart ?? 0, value?.evidenceEnd ?? 0)).toBe(value?.evidence);
      const reviews = await h.prisma.review.findMany({ where: { valueId: value?.id ?? '' } });
      expect(reviews).toHaveLength(1);
      const original = v1Reviews.find((r) => r.valueId === prev?.id);
      expect(reviews[0]).toMatchObject({
        decision: 'approved',
        correctedValue: null,
        note: original?.note,
        carriedFromReviewId: original?.id,
      });
    }

    // v1 is untouched.
    expect(await valuesOf(h.prisma, v1)).toEqual(v1Values);
    const v1After = await h.prisma.review.findMany({ where: { value: { versionId: v1 } }, orderBy: { seq: 'asc' } });
    expect(v1After).toEqual(v1Reviews);
    expect((await versionRow(h.prisma, v1)).status).toBe('extracted');

    // Progress as the API will compute it.
    const withReviews = await h.prisma.extractedValue.findMany({
      where: { versionId: v2 },
      include: { reviews: { orderBy: { seq: 'desc' }, take: 1 } },
    });
    const progress = summariseProgress(
      withReviews.map((v) => ({
        isGap: v.value === null,
        state: reviewState(v.reviews[0] ?? null),
      })),
    );
    expect(progress).toMatchObject({ pending: 2, carriedOver: 3, approved: 0, corrected: 0, total: 5 });
  });

  it('a carried review always points at the original human review, also from v3 on', async () => {
    const rt = h.runtime({ extractor: createStub() });
    const v1 = await seedInvoiceV1(h.prisma);
    expect(await rt.processVersion(v1)).toBe('extracted');
    const v1Values = await valuesOf(h.prisma, v1);
    for (const value of v1Values) {
      await h.prisma.review.create({ data: { valueId: value.id, decision: 'approved', note: `ok ${value.field}` } });
    }
    const v1Reviews = await h.prisma.review.findMany({ where: { value: { versionId: v1 } } });

    const v2 = await uploadInvoiceVersion(h.prisma, 'invoice-001.pdf');
    expect(await rt.processVersion(v2)).toBe('extracted');
    const v3 = await uploadInvoiceVersion(h.prisma, 'invoice-001.pdf');
    expect(await rt.processVersion(v3)).toBe('extracted');

    const originalByField = new Map(v1Values.map((v) => [v.field, v1Reviews.find((r) => r.valueId === v.id)?.id]));
    for (const [version, label] of [[v2, 'v2'], [v3, 'v3']] as const) {
      const values = await valuesOf(h.prisma, version);
      expect(values).toHaveLength(5);
      for (const value of values) {
        const reviews = await h.prisma.review.findMany({ where: { valueId: value.id } });
        expect(reviews, `${label} ${value.field}`).toHaveLength(1);
        expect(reviews[0]?.carriedFromReviewId, `${label} ${value.field}`).toBe(originalByField.get(value.field));
      }
    }
  });
});
