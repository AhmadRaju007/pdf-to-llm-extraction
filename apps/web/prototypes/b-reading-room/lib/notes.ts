import type { ValueView } from '@lomi/core';
import { splitHighlight } from '@/lib/highlight';

/** True when the value has a quote that can be found in the text (same rule as the highlight). */
export function hasQuote(value: ValueView, text: string | null): boolean {
  if (text === null) return false;
  const [, quote] = splitHighlight(text, value.evidenceStart, value.evidenceEnd);
  return quote !== '';
}

/**
 * Reading order: values without a quote (gaps) first, because they sit at the top of the margin
 * column, then the quoted values in the order their quotes appear in the text.
 */
export function readingOrder(values: readonly ValueView[], text: string | null): ValueView[] {
  const quoted = values
    .filter((value) => hasQuote(value, text))
    .toSorted((a, b) => (a.evidenceStart ?? 0) - (b.evidenceStart ?? 0));
  const unquoted = values.filter((value) => !hasQuote(value, text));
  return [...unquoted, ...quoted];
}

/** Values that still need a review come first; reading order is kept inside each group. */
export function needsReviewFirst(ordered: readonly ValueView[]): ValueView[] {
  return [...ordered.filter((value) => value.state === 'pending'), ...ordered.filter((value) => value.state !== 'pending')];
}

/** The next value after `currentId` (wrapping) that still needs a review, or null. */
export function nextNeedsReview(ordered: readonly ValueView[], currentId: string): ValueView | null {
  const currentIndex = ordered.findIndex((value) => value.id === currentId);
  for (let step = 1; step < ordered.length; step += 1) {
    const candidate = ordered[(currentIndex + step) % ordered.length];
    if (candidate?.state === 'pending') return candidate;
  }
  return null;
}

/** The value `offset` steps from `currentId` in reading order, wrapping at both ends. */
export function stepFrom(ordered: readonly ValueView[], currentId: string | null, offset: 1 | -1): ValueView | null {
  if (ordered.length === 0) return null;
  const currentIndex = ordered.findIndex((value) => value.id === currentId);
  if (currentIndex < 0) return offset === 1 ? (ordered[0] ?? null) : (ordered.at(-1) ?? null);
  return ordered[(currentIndex + offset + ordered.length) % ordered.length] ?? null;
}
