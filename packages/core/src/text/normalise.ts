import { findInstructionLike } from './instruction.js';
import type { InstructionMatch } from './instruction.js';
import {
  QUOTE_DASH_FOLD,
  UNUSUAL_WHITESPACE,
  formatCodePoint,
  isInvisibleCodePoint,
} from './tables.js';

export type ParseWarning =
  | { code: 'invisible_chars_stripped'; count: number; codepoints: string[] }
  | { code: 'unusual_whitespace_replaced'; count: number }
  | { code: 'instruction_like_text'; matches: InstructionMatch[] };

export interface InvisibleCharHit {
  codepoint: string;
  /** UTF-16 index into the inspected string. */
  index: number;
}

/** Lists invisible characters (see INVISIBLE_RANGES) with their UTF-16 index. '\n' and '\t' are not reported. */
export function findInvisibleChars(text: string): InvisibleCharHit[] {
  const hits: InvisibleCharHit[] = [];
  let i = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    if (isInvisibleCodePoint(cp)) hits.push({ codepoint: formatCodePoint(cp), index: i });
    i += ch.length;
  }
  return hits;
}

/** Lists unusual whitespace characters (NBSP, thin space, tab, ...) with their UTF-16 index. */
export function findUnusualWhitespace(text: string): InvisibleCharHit[] {
  const hits: InvisibleCharHit[] = [];
  let i = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    if (UNUSUAL_WHITESPACE.has(cp)) hits.push({ codepoint: formatCodePoint(cp), index: i });
    i += ch.length;
  }
  return hits;
}

interface FoldCounts {
  invisible: Record<string, number>;
  invisibleCount: number;
  whitespaceCount: number;
}

function foldWithCounts(raw: string): { text: string; counts: FoldCounts } {
  const counts: FoldCounts = { invisible: {}, invisibleCount: 0, whitespaceCount: 0 };

  const unified = raw.replace(/\r\n?/g, '\n');

  // 1. strip invisible characters (before NFKC)
  let afterStrip = '';
  for (const ch of unified) {
    const cp = ch.codePointAt(0) as number;
    if (isInvisibleCodePoint(cp)) {
      const label = formatCodePoint(cp);
      counts.invisible[label] = (counts.invisible[label] ?? 0) + 1;
      counts.invisibleCount++;
    } else {
      afterStrip += ch;
    }
  }

  // 2. unusual whitespace (counted on the stripped text, before NFKC folds most of it into U+0020),
  //    plus U+2033, which NFKC would otherwise decompose into two U+2032 primes
  let preNfkc = '';
  for (const ch of afterStrip) {
    const cp = ch.codePointAt(0) as number;
    if (UNUSUAL_WHITESPACE.has(cp)) {
      preNfkc += ' ';
      counts.whitespaceCount++;
    } else {
      preNfkc += cp === 0x2033 ? '"' : ch;
    }
  }

  // 3. NFKC
  const nfkc = preNfkc.normalize('NFKC');

  // 4. whitespace NFKC could have introduced + quote/dash folding
  let out = '';
  for (const ch of nfkc) {
    const cp = ch.codePointAt(0) as number;
    if (UNUSUAL_WHITESPACE.has(cp)) {
      out += ' ';
      counts.whitespaceCount++;
    } else {
      out += QUOTE_DASH_FOLD.get(cp) ?? ch;
    }
  }
  return { text: out, counts };
}

/** The character-level folds normaliseText applies, so a model quote can be matched against stored text. */
export function foldCharacters(input: string): string {
  return foldWithCounts(input).text;
}

/**
 * Applied once at parse time. The result is exactly what the model sees and what
 * evidence is validated and displayed against. Does not collapse spaces or trim lines.
 */
export function normaliseText(raw: string): { text: string; warnings: ParseWarning[] } {
  const warnings: ParseWarning[] = [];
  const { text: out, counts } = foldWithCounts(raw);

  if (counts.invisibleCount > 0) {
    warnings.push({
      code: 'invisible_chars_stripped',
      count: counts.invisibleCount,
      codepoints: Object.keys(counts.invisible).toSorted(),
    });
  }
  if (counts.whitespaceCount > 0) warnings.push({ code: 'unusual_whitespace_replaced', count: counts.whitespaceCount });

  const matches = findInstructionLike(out);
  if (matches.length > 0) warnings.push({ code: 'instruction_like_text', matches });

  return { text: out, warnings };
}
