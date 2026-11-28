import type { ValueView } from '@lomi/core';
import { hasQuote } from './notes';

export interface TextSegment {
  key: string;
  text: string;
  /** Values whose quote starts exactly here: each gets an invisible anchor span. */
  anchorIds: string[];
  /** The value this piece of text belongs to (the selected one wins when quotes overlap), or null. */
  ownerId: string | null;
  highlighted: boolean;
}

interface Quote {
  id: string;
  start: number;
  end: number;
}

function collectQuotes(text: string, values: readonly ValueView[]): Quote[] {
  return values
    .filter((value) => hasQuote(value, text))
    .map((value) => ({ id: value.id, start: value.evidenceStart ?? 0, end: value.evidenceEnd ?? 0 }))
    .toSorted((a, b) => a.start - b.start || a.end - b.end);
}

function cutPoints(text: string, quotes: readonly Quote[]): number[] {
  const points = new Set<number>([0, text.length]);
  for (const quote of quotes) {
    points.add(quote.start);
    points.add(quote.end);
  }
  return [...points].toSorted((a, b) => a - b);
}

function pickOwner(covering: readonly Quote[], selectedId: string | null): string | null {
  if (covering.length === 0) return null;
  const selected = covering.find((quote) => quote.id === selectedId);
  return (selected ?? covering[0])?.id ?? null;
}

/**
 * Cuts the document text at every quote boundary of ALL values, so each quote has an anchor and a
 * piece of text that can be clicked. Only the selected value's quote is highlighted.
 */
export function buildSegments(text: string, values: readonly ValueView[], selectedId: string | null): TextSegment[] {
  const quotes = collectQuotes(text, values);
  const points = cutPoints(text, quotes);
  const segments: TextSegment[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index] ?? 0;
    const end = points[index + 1] ?? start;
    const covering = quotes.filter((quote) => quote.start <= start && quote.end >= end);
    const ownerId = pickOwner(covering, selectedId);
    segments.push({
      key: `${start}-${end}`,
      text: text.slice(start, end),
      anchorIds: quotes.filter((quote) => quote.start === start).map((quote) => quote.id),
      ownerId,
      highlighted: ownerId !== null && ownerId === selectedId,
    });
  }
  return segments;
}
