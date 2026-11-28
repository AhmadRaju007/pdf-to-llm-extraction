import { buildValues, decideCarryOver, fieldsFor } from '@lomi/core';
import type { CarryOverBaseline, DocumentType, GapReasonCode, ModelFieldOutput } from '@lomi/core';
import type { Prisma, PrismaClient } from '@lomi/db';
import type { CallRecord } from './fail.js';

export interface CommitInput {
  versionId: string;
  documentId: string;
  version: number;
  attempt: number;
  type: DocumentType;
  text: string;
  output: Readonly<Record<string, ModelFieldOutput>>;
  call: CallRecord;
}

/** A value that became a gap, described without any of its text: only the field, why, and the quote's length. */
export interface RejectedEvidence {
  field: string;
  gapReasonCode: GapReasonCode;
  quoteLength: number;
}

export interface CommitCounts {
  values: number;
  gaps: number;
  /** Values that took a review over from the baseline version. */
  carriedOver: number;
  /** Found values still waiting for a review (not carried over). */
  pending: number;
}

export type CommitResult =
  | { kind: 'committed'; valueCount: number; counts: CommitCounts; rejected: RejectedEvidence[] }
  | { kind: 'stale' };

class StaleError extends Error {}

interface BaselineRow {
  id: string;
  field: string;
  value: string | null;
  evidence: string | null;
  gap_reason_code: GapReasonCode | null;
  review_id: string | null;
  decision: 'approved' | 'corrected' | null;
  corrected_value: string | null;
}

/**
 * Writes the values, carries reviews over and marks the version extracted, all in one
 * transaction under a lock on the document row. Anything unexpected rolls back.
 */
export async function commitExtraction(prisma: PrismaClient, input: CommitInput): Promise<CommitResult> {
  try {
    return await prisma.$transaction((tx) => commitInTransaction(tx, input), {
      timeout: 30_000,
      maxWait: 10_000,
    });
  } catch (err) {
    if (err instanceof StaleError) return { kind: 'stale' };
    throw err;
  }
}

async function commitInTransaction(tx: Prisma.TransactionClient, input: CommitInput): Promise<CommitResult> {
  const { versionId, documentId, attempt } = input;

  // Lock the document so two versions of it never commit at the same time.
  await tx.$queryRaw`SELECT id FROM documents WHERE id = ${documentId} FOR UPDATE`;

  // Fence: lock this version row and check it is still extracting under my attempt.
  const mine = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM document_versions
    WHERE id = ${versionId}::uuid AND status = 'extracting' AND attempt = ${attempt}
    FOR UPDATE
  `;
  if (mine.length === 0) return { kind: 'stale' };

  // Close this attempt's run row with what the provider received and returned.
  await tx.$executeRaw`
    UPDATE extraction_runs
    SET finished_at = now(),
        duration_ms = (EXTRACT(EPOCH FROM (now() - started_at)) * 1000)::int,
        error_code = NULL, error_message = NULL,
        request = COALESCE(${json(input.call.request)}::jsonb, request), raw_response = ${json(input.call.rawResponse)}::jsonb
    WHERE version_id = ${versionId}::uuid AND attempt = ${attempt}
  `;

  const defs = fieldsFor(input.type);
  const drafts = buildValues(defs, input.output, input.text);

  // Baseline: the latest earlier version of this document that is extracted.
  const baselines = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM document_versions
    WHERE document_id = ${documentId} AND version < ${input.version} AND status = 'extracted'
    ORDER BY version DESC LIMIT 1
  `;
  const baselineId = baselines[0]?.id ?? null;

  // The baseline's values, each with its latest review (highest seq).
  const baselineRows = baselineId
    ? await tx.$queryRaw<BaselineRow[]>`
        SELECT v.id::text AS id, v.field, v.value, v.evidence,
               v.gap_reason_code::text AS gap_reason_code,
               r.id::text AS review_id, r.decision::text AS decision, r.corrected_value
        FROM extracted_values v
        LEFT JOIN LATERAL (
          SELECT id, decision, corrected_value FROM reviews
          WHERE value_id = v.id ORDER BY seq DESC LIMIT 1
        ) r ON true
        WHERE v.version_id = ${baselineId}::uuid
      `
    : [];
  const baselineByField = new Map(baselineRows.map((r) => [r.field, r]));

  let valueCount = 0;
  let gaps = 0;
  let carriedOver = 0;
  let pending = 0;
  const rejected: RejectedEvidence[] = [];
  for (const draft of drafts) {
    const row = baselineByField.get(draft.field);
    const baseline: CarryOverBaseline | null = row
      ? {
          valueId: row.id,
          value: row.value,
          evidence: row.evidence,
          gapReasonCode: row.gap_reason_code,
          latestReview:
            row.review_id && row.decision
              ? { id: row.review_id, decision: row.decision, correctedValue: row.corrected_value }
              : null,
        }
      : null;

    const decision = decideCarryOver({
      fieldType: draft.fieldType,
      newText: input.text,
      draft,
      baseline,
      hasBaselineVersion: baselineId !== null,
    });
    const d = decision.draft;

    // Insert the value; a second writer with the same (version, field) changes nothing.
    const inserted = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO extracted_values (
        version_id, field, field_type, value, raw_value, evidence, evidence_start, evidence_end,
        gap_reason_code, gap_reason, rejected_evidence, previous_value_id, change_reason
      ) VALUES (
        ${versionId}::uuid, ${d.field}, ${d.fieldType}, ${d.value}, ${d.rawValue}, ${d.evidence},
        ${d.evidenceStart}, ${d.evidenceEnd},
        ${d.gapReasonCode}::gap_reason, ${d.gapReason}, ${d.rejectedEvidence},
        ${decision.previousValueId}::uuid, ${decision.changeReason}::change_reason
      )
      ON CONFLICT (version_id, field) DO NOTHING
      RETURNING id::text AS id
    `;
    const newValueId = inserted[0]?.id;
    if (!newValueId) continue;
    valueCount++;
    if (d.gapReasonCode !== null) {
      gaps++;
      // Only a quote that was actually rejected; a not_found gap has none to report.
      if (d.rejectedEvidence !== null) {
        rejected.push({ field: d.field, gapReasonCode: d.gapReasonCode, quoteLength: d.rejectedEvidence.length });
      }
    } else {
      pending++;
    }

    if (decision.kind === 'unchanged' && decision.copyReviewFromId) {
      // Carry the baseline's latest review over as a new row pointing at the original human review (never at an earlier copy).
      await tx.$executeRaw`
        INSERT INTO reviews (value_id, decision, corrected_value, note, carried_from_review_id)
        SELECT ${newValueId}::uuid, decision, corrected_value, note, COALESCE(carried_from_review_id, id)
        FROM reviews WHERE id = ${decision.copyReviewFromId}::uuid
      `;
      carriedOver++;
      if (d.gapReasonCode === null) pending--;
    }
  }

  // Commit fence: extracting -> extracted, only if still mine; exactly one row or roll back.
  const done = await tx.$executeRaw`
    UPDATE document_versions
    SET status = 'extracted', extracted_at = now(), lease_expires_at = NULL,
        error_code = NULL, error_message = NULL, updated_at = now()
    WHERE id = ${versionId}::uuid AND status = 'extracting' AND attempt = ${attempt}
  `;
  if (done !== 1) throw new StaleError('version no longer owned by this attempt');

  const counts = { values: valueCount, gaps, carriedOver, pending };
  return { kind: 'committed', valueCount, counts, rejected };
}

const json = (value: unknown): string | null =>
  value === undefined || value === null ? null : JSON.stringify(value);
