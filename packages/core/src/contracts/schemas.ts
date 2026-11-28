import { z } from 'zod';
import { GAP_REASON_CODES } from '../extract/buildValues.js';
import { DOCUMENT_TYPES, FIELD_TYPES } from '../registry/index.js';
import { ERROR_CODES } from './errors.js';
import type { Result } from './result.js';
import { err, ok } from './result.js';

// ---- envelopes ----

export function successEnvelope<T extends z.ZodType>(data: T) {
  return z.object({ success: z.literal(true), data });
}
export type SuccessEnvelope<T> = { success: true; data: T };

export const errorEnvelope = z.object({
  success: z.literal(false),
  data: z.null(),
  message: z.string(),
  code: z.enum(ERROR_CODES),
  /** Same value as the x-request-id response header; quote it when reporting a problem. */
  requestId: z.string().optional(),
});
export type ErrorEnvelope = z.infer<typeof errorEnvelope>;

// ---- requests ----

export const documentTypeSchema = z.enum(DOCUMENT_TYPES);

export const createDocumentBody = z.object({
  type: documentTypeSchema,
  title: z.string().max(200).optional(),
});
export type CreateDocumentBody = z.infer<typeof createDocumentBody>;

export const reviewBody = z
  .object({
    decision: z.enum(['approved', 'corrected']),
    correctedValue: z.string().optional(),
    note: z.string().max(2000).optional(),
  })
  .refine((b) => b.decision !== 'corrected' || (b.correctedValue ?? '').trim() !== '', {
    path: ['correctedValue'],
    message: 'correction_value_required',
  });
export type ReviewBody = z.infer<typeof reviewBody>;

export function parseReviewBody(input: unknown): Result<ReviewBody> {
  const parsed = reviewBody.safeParse(input);
  if (parsed.success) return ok(parsed.data);
  if (parsed.error.issues.some((i) => i.message === 'correction_value_required')) {
    return err('correction_value_required');
  }
  return err('validation_failed', undefined, parsed.error.issues);
}

export const versionQuery = z.object({
  version: z.coerce.number().int().positive().optional(),
});
export type VersionQuery = z.infer<typeof versionQuery>;

// ---- responses ----

const isoDate = z.string();
const fieldTypeSchema = z.enum(FIELD_TYPES);
const gapCodeSchema = z.enum(GAP_REASON_CODES);
const reviewStateSchema = z.enum(['pending', 'approved', 'corrected', 'carried_over']);
const changeReasonSchema = z.enum(['value_changed', 'evidence_changed', 'became_gap', 'new_field']);

export const progressSchema = z.object({
  pending: z.number().int(),
  approved: z.number().int(),
  corrected: z.number().int(),
  carriedOver: z.number().int(),
  gaps: z.number().int(),
  total: z.number().int(),
});
export type Progress = z.infer<typeof progressSchema>;

export const documentListItemSchema = z.object({
  id: z.string(),
  type: documentTypeSchema,
  title: z.string(),
  currentVersion: z.number().int(),
  status: z.string(),
  needsReview: z.number().int(),
  hasWarnings: z.boolean(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  updatedAt: isoDate,
});
export type DocumentListItem = z.infer<typeof documentListItemSchema>;

export const reviewViewSchema = z.object({
  id: z.string(),
  decision: z.enum(['approved', 'corrected']),
  correctedValue: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: isoDate,
  carriedFromReviewId: z.string().nullable(),
});
export type ReviewView = z.infer<typeof reviewViewSchema>;

const gapViewSchema = z.object({
  code: gapCodeSchema,
  reason: z.string(),
  rejectedEvidence: z.string().nullable(),
});

export const valueViewSchema = z.object({
  id: z.string(),
  field: z.string(),
  fieldType: fieldTypeSchema,
  label: z.string(),
  value: z.string().nullable(),
  rawValue: z.string().nullable(),
  evidence: z.string().nullable(),
  evidenceStart: z.number().int().nullable(),
  evidenceEnd: z.number().int().nullable(),
  gap: gapViewSchema.nullable(),
  changeReason: changeReasonSchema.nullable(),
  state: reviewStateSchema,
  review: reviewViewSchema.nullable(),
  previous: z
    .object({
      valueId: z.string(),
      version: z.number().int(),
      value: z.string().nullable(),
      evidence: z.string().nullable(),
      gap: gapViewSchema.nullable(),
      review: reviewViewSchema.nullable(),
    })
    .nullable(),
});
export type ValueView = z.infer<typeof valueViewSchema>;

export const versionViewSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  status: z.string(),
  attempt: z.number().int(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  warnings: z.array(z.object({ code: z.string(), message: z.string() })),
  parser: z.string().nullable(),
  parsedText: z.string().nullable(),
  createdAt: isoDate,
  extractedAt: isoDate.nullable(),
});
export type VersionView = z.infer<typeof versionViewSchema>;

export const documentDetailSchema = z.object({
  id: z.string(),
  type: documentTypeSchema,
  title: z.string(),
  currentVersion: z.number().int(),
  isCurrent: z.boolean(),
  version: versionViewSchema,
  versions: z.array(z.object({ version: z.number().int(), status: z.string(), createdAt: isoDate })),
  values: z.array(valueViewSchema),
  summary: z.object({
    changed: z.number().int(),
    carriedOver: z.number().int(),
    pending: z.number().int(),
    approved: z.number().int(),
    corrected: z.number().int(),
    gaps: z.number().int(),
    baselineVersion: z.number().int().nullable(),
  }),
});
export type DocumentDetail = z.infer<typeof documentDetailSchema>;
