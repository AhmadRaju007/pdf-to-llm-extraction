import { collapseWhitespace, findEvidence, rangesOverlap } from '../evidence/index.js';
import type { EvidenceMatch } from '../evidence/index.js';
import type { GapReasonCode, ValueDraft } from '../extract/buildValues.js';
import type { FieldType } from '../registry/index.js';
import { valuesEqual } from '../values/index.js';

/**
 * Carry-over rule (settled):
 *
 * The baseline is the latest earlier version with status extracted (the caller
 * picks it). "Changed" is computed from evidence and value only, whether or not
 * a review exists. Unchanged if:
 *  (a) both are not_found gaps, unless a reviewer corrected the baseline (then it is became_gap); or
 *  (b) the baseline evidence still occurs in the new text, exactly once or with
 *      one occurrence overlapping the new quote, and the canonical new value
 *      equals the baseline's extracted value or its reviewer-corrected value; or
 *  (c) the baseline evidence still occurs and the new quote is contained in it;
 *      then the baseline value is kept.
 * Unchanged values store the baseline passage re-anchored in the new text. If
 * the baseline had a review, it is copied as a new row pointing at the original.
 * Everything else is pending with previous_value_id and a stored reason code.
 *
 * Character offsets of the baseline are never compared (the baseline input does
 * not even carry them). The only offset comparison made here is between two
 * ranges that are both in the NEW text.
 */

export type ChangeReason = 'value_changed' | 'evidence_changed' | 'became_gap' | 'new_field';
export type UnchangedRule = 'both_not_found' | 'same_evidence_same_value' | 'quote_within_baseline';

export interface BaselineReview {
  id: string;
  decision: 'approved' | 'corrected';
  correctedValue: string | null;
}

export interface CarryOverBaseline {
  valueId: string;
  value: string | null;
  evidence: string | null;
  gapReasonCode: GapReasonCode | null;
  latestReview: BaselineReview | null;
}

export interface CarryOverInput {
  fieldType: FieldType;
  newText: string;
  draft: ValueDraft;
  baseline: CarryOverBaseline | null;
  hasBaselineVersion: boolean;
}

export type CarryOverDecision =
  | {
      kind: 'unchanged';
      draft: ValueDraft;
      previousValueId: string;
      changeReason: null;
      copyReviewFromId: string | null;
      rule: UnchangedRule;
    }
  | {
      kind: 'changed';
      draft: ValueDraft;
      previousValueId: string | null;
      changeReason: ChangeReason | null;
    };

const isGapDraft = (d: ValueDraft): boolean => d.gapReasonCode !== null || d.value === null;
const isGapBaseline = (b: CarryOverBaseline): boolean =>
  b.gapReasonCode !== null || b.value === null || b.evidence === null;

function reanchor(draft: ValueDraft, m: EvidenceMatch, value: string): ValueDraft {
  return { ...draft, value, evidence: m.slice, evidenceStart: m.start, evidenceEnd: m.end };
}

export function decideCarryOver(input: CarryOverInput): CarryOverDecision {
  const { fieldType, newText, draft, baseline, hasBaselineVersion } = input;

  if (!hasBaselineVersion) {
    return { kind: 'changed', draft, previousValueId: null, changeReason: null };
  }
  if (!baseline) {
    return { kind: 'changed', draft, previousValueId: null, changeReason: 'new_field' };
  }
  const review = baseline.latestReview;
  const prev = baseline.valueId;

  const newGap = isGapDraft(draft);
  const baseGap = isGapBaseline(baseline);

  // (a) both are not_found gaps.
  if (newGap && baseGap && draft.gapReasonCode === 'not_found' && baseline.gapReasonCode === 'not_found') {
    if (review?.decision === 'corrected') {
      return { kind: 'changed', draft, previousValueId: prev, changeReason: 'became_gap' };
    }
    return {
      kind: 'unchanged',
      draft,
      previousValueId: prev,
      changeReason: null,
      copyReviewFromId: review?.id ?? null,
      rule: 'both_not_found',
    };
  }
  if (newGap) {
    return { kind: 'changed', draft, previousValueId: prev, changeReason: 'became_gap' };
  }
  if (baseGap) {
    return { kind: 'changed', draft, previousValueId: prev, changeReason: 'value_changed' };
  }

  // Both found from here on. Narrow the nullable fields.
  const newValue = draft.value;
  const baseValue = baseline.value;
  const baseEvidence = baseline.evidence;
  if (newValue === null || baseValue === null || baseEvidence === null) {
    return { kind: 'changed', draft, previousValueId: prev, changeReason: 'value_changed' };
  }

  const corrected =
    review && review.decision === 'corrected' && review.correctedValue !== null
      ? review.correctedValue
      : null;
  const equalsBaseline = valuesEqual(fieldType, newValue, baseValue);
  const equalsCorrected = corrected !== null && valuesEqual(fieldType, newValue, corrected);

  const occ = findEvidence(newText, baseEvidence);
  const matches = occ.ok ? occ.matches : [];

  // Range of the new quote, in the NEW text. Both ranges below are offsets into newText.
  const draftRange =
    draft.evidenceStart !== null && draft.evidenceEnd !== null
      ? { start: draft.evidenceStart, end: draft.evidenceEnd }
      : null;
  const overlapping = draftRange ? matches.filter((m) => rangesOverlap(m, draftRange)) : [];

  // (b)
  const bAnchor =
    matches.length === 1 ? matches[0] : overlapping.length === 1 ? overlapping[0] : undefined;
  if (bAnchor && (equalsBaseline || equalsCorrected)) {
    return {
      kind: 'unchanged',
      draft: reanchor(draft, bAnchor, newValue),
      previousValueId: prev,
      changeReason: null,
      copyReviewFromId: review?.id ?? null,
      rule: 'same_evidence_same_value',
    };
  }

  // (c)
  if (
    matches.length > 0 &&
    draft.evidence !== null &&
    collapseWhitespace(baseEvidence).includes(collapseWhitespace(draft.evidence).trim())
  ) {
    const cAnchor =
      overlapping.length === 1 ? overlapping[0] : matches.length === 1 ? matches[0] : undefined;
    if (cAnchor) {
      return {
        kind: 'unchanged',
        draft: reanchor(draft, cAnchor, baseValue),
        previousValueId: prev,
        changeReason: null,
        copyReviewFromId: review?.id ?? null,
        rule: 'quote_within_baseline',
      };
    }
  }

  return {
    kind: 'changed',
    draft,
    previousValueId: prev,
    changeReason: !equalsBaseline && !equalsCorrected ? 'value_changed' : 'evidence_changed',
  };
}

// ---- review state and progress ----

export type ReviewState = 'pending' | 'approved' | 'corrected' | 'carried_over';

export function reviewState(
  latestReview: null | { decision: 'approved' | 'corrected'; carriedFromReviewId: string | null },
): ReviewState {
  if (!latestReview) return 'pending';
  if (latestReview.carriedFromReviewId) return 'carried_over';
  return latestReview.decision;
}

export interface ProgressCounts {
  pending: number;
  approved: number;
  corrected: number;
  carriedOver: number;
  gaps: number;
  total: number;
}

/**
 * The four review states are mutually exclusive and cover every value
 * (pending + approved + corrected + carriedOver = total), gaps included: a gap
 * still needs a reviewer to confirm or correct it. `gaps` is an extra count
 * that overlaps the states.
 */
export function summariseProgress(
  values: readonly { isGap: boolean; state: ReviewState }[],
): ProgressCounts {
  const p: ProgressCounts = { pending: 0, approved: 0, corrected: 0, carriedOver: 0, gaps: 0, total: 0 };
  for (const v of values) {
    p.total++;
    if (v.isGap) p.gaps++;
    if (v.state === 'pending') p.pending++;
    else if (v.state === 'approved') p.approved++;
    else if (v.state === 'corrected') p.corrected++;
    else p.carriedOver++;
  }
  return p;
}
