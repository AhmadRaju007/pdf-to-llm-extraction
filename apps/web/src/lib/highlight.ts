export type HighlightParts = readonly [before: string, mark: string, after: string];

/**
 * Splits text around the evidence slice [start, end). Offsets that are missing,
 * non-integer, reversed, empty or out of range yield no highlight: the whole
 * text comes back as `before`. Never throws.
 */
export function splitHighlight(
  text: string,
  start: number | null | undefined,
  end: number | null | undefined,
): HighlightParts {
  if (
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end <= start ||
    end > text.length
  ) {
    return [text, '', ''];
  }
  return [text.slice(0, start), text.slice(start, end), text.slice(end)];
}
