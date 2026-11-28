import type { DocumentType, ReviewView, ValueView } from '@lomi/core';

export const DOCUMENT_TYPE_LABELS: Record<DocumentType, string> = {
  invoice: 'Invoice',
  lease: 'Lease',
  market_report: 'Market report',
};

type ChangeReason = NonNullable<ValueView['changeReason']>;

export const CHANGE_REASON_TEXT: Record<ChangeReason, string> = {
  value_changed: 'The value is different from the earlier version.',
  evidence_changed: 'The supporting text in the document changed.',
  became_gap: 'The earlier version had a value but this version could not find one.',
  new_field: 'This field was not extracted in the earlier version.',
};

type GapCode = NonNullable<ValueView['gap']>['code'];

export const GAP_CODE_TEXT: Record<GapCode, string> = {
  not_found: 'The model did not find this in the document.',
  evidence_not_in_text: 'The quote the model gave is not in the document text.',
  evidence_too_short: 'The quote the model gave is too short to trust.',
  value_not_in_evidence: 'The value does not appear in the quote the model gave.',
  value_unparseable: 'The value could not be read in the expected format.',
  missing_in_output: 'The model left this field out of its answer.',
};

/** Short heading that says why a value is a gap. */
export const GAP_CODE_HEADING: Record<GapCode, string> = {
  not_found: 'Not found',
  evidence_not_in_text: 'Evidence rejected',
  evidence_too_short: 'Quote too short',
  value_not_in_evidence: 'Value not in quote',
  value_unparseable: 'Value unreadable',
  missing_in_output: 'Missing from output',
};

type ReviewState = ValueView['state'];

export const STATE_TEXT: Record<ReviewState, string> = {
  pending: 'Needs review',
  approved: 'Approved',
  corrected: 'Corrected',
  carried_over: 'Carried over',
};

export function describeReview(review: ReviewView | null): string {
  if (!review) return 'Not reviewed';
  const base =
    review.decision === 'corrected' ? `Corrected to ${review.correctedValue ?? '(empty)'}` : 'Approved';
  return review.note ? `${base}. Note: ${review.note}` : base;
}

export function statusLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}
