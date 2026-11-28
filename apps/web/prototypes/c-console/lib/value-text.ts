import type { ValueView } from '@lomi/core';
import { GAP_CODE_HEADING } from '@/lib/labels';

type ChangeReason = NonNullable<ValueView['changeReason']>;

const CHANGE_REASON_SHORT: Record<ChangeReason, string> = {
  value_changed: 'value changed',
  evidence_changed: 'evidence changed',
  became_gap: 'now a gap',
  new_field: 'new field',
};

/** What the earlier version said, in a few words. */
function previousText(previous: NonNullable<ValueView['previous']>): string {
  if (previous.gap) return GAP_CODE_HEADING[previous.gap.code];
  return previous.value ?? 'Not found';
}

/** One short line under a value that changed, for example "was 2025-10-14 (value changed)". */
export function changeHint(value: ValueView): string | null {
  if (!value.changeReason) return null;
  const reason = CHANGE_REASON_SHORT[value.changeReason];
  if (!value.previous) return reason;
  return `was ${previousText(value.previous)} (${reason})`;
}

/** What the model extracted, for the "Extracted: ..." line under a corrected value. */
export function extractedText(value: ValueView): string {
  if (value.gap) return GAP_CODE_HEADING[value.gap.code];
  return value.value ?? 'Not found';
}

export function isCorrection(value: ValueView): boolean {
  return value.review?.decision === 'corrected';
}

/** "chars 675-695" for the quote that is shown, or null when there is no usable range. */
export function describeCharRange(start: number | null | undefined, end: number | null | undefined): string | null {
  if (typeof start !== 'number' || typeof end !== 'number') return null;
  return `chars ${start}-${end}`;
}
