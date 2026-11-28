import { fieldsFor, reviewState } from '@lomi/core';
import type { DocumentType, ReviewView, ValueView } from '@lomi/core';
import type { Prisma } from '@lomi/db';

/** Everything needed to render a value: its latest review and the value it was carried from. */
export const valueInclude = {
  reviews: { orderBy: { seq: 'desc' }, take: 1 },
  previousValue: {
    include: {
      version: { select: { version: true } },
      reviews: { orderBy: { seq: 'desc' }, take: 1 },
    },
  },
} satisfies Prisma.ExtractedValueInclude;

export type ValueRow = Prisma.ExtractedValueGetPayload<{ include: typeof valueInclude }>;
type ReviewRow = ValueRow['reviews'][number];

export function toReviewView(r: ReviewRow | undefined): ReviewView | null {
  if (!r) return null;
  return {
    id: r.id,
    decision: r.decision,
    correctedValue: r.correctedValue,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
    carriedFromReviewId: r.carriedFromReviewId,
  };
}

function toGapView(v: {
  gapReasonCode: ValueRow['gapReasonCode'];
  gapReason: string | null;
  rejectedEvidence: string | null;
}): ValueView['gap'] {
  if (v.gapReasonCode === null) return null;
  return { code: v.gapReasonCode, reason: v.gapReason ?? '', rejectedEvidence: v.rejectedEvidence };
}

export function toValueView(row: ValueRow, docType: DocumentType): ValueView {
  const review = toReviewView(row.reviews[0]);
  const prev = row.previousValue;
  return {
    id: row.id,
    field: row.field,
    fieldType: row.fieldType as ValueView['fieldType'],
    label: fieldsFor(docType).find((f) => f.field === row.field)?.label ?? row.field,
    value: row.value,
    rawValue: row.rawValue,
    evidence: row.evidence,
    evidenceStart: row.evidenceStart,
    evidenceEnd: row.evidenceEnd,
    gap: toGapView(row),
    changeReason: row.changeReason,
    state: reviewState(review),
    review,
    previous: prev
      ? {
          valueId: prev.id,
          version: prev.version.version,
          value: prev.value,
          evidence: prev.evidence,
          gap: toGapView(prev),
          review: toReviewView(prev.reviews[0]),
        }
      : null,
  };
}

/** Registry order first, anything unknown after it. */
export function sortByRegistry<T extends { field: string }>(rows: T[], docType: DocumentType): T[] {
  const order = new Map(fieldsFor(docType).map((f, i) => [f.field, i] as const));
  return rows.toSorted((a, b) => (order.get(a.field) ?? 999) - (order.get(b.field) ?? 999));
}
