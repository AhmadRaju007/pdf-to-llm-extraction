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

/**
 * Applied once at parse time. The result is exactly what the model sees and what
 * evidence is validated and displayed against. Does not collapse spaces or trim lines.
 */
export function normaliseText(raw: string): { text: string; warnings: ParseWarning[] } {
  const warnings: ParseWarning[] = [];

  const unified = raw.replace(/\r\n?/g, '\n');

  // 1. strip invisible characters (before NFKC)
  const stripped: Record<string, number> = {};
  let strippedCount = 0;
  let afterStrip = '';
  for (const ch of unified) {
    const cp = ch.codePointAt(0) as number;
    if (isInvisibleCodePoint(cp)) {
      const label = formatCodePoint(cp);
      stripped[label] = (stripped[label] ?? 0) + 1;
      strippedCount++;
    } else {
      afterStrip += ch;
    }
  }
  if (strippedCount > 0) {
    warnings.push({
      code: 'invisible_chars_stripped',
      count: strippedCount,
      codepoints: Object.keys(stripped).toSorted(),
    });
  }

  // 2. unusual whitespace (counted on the stripped text, before NFKC folds most of it into U+0020),
  //    plus U+2033, which NFKC would otherwise decompose into two U+2032 primes
  let wsCount = 0;
  let preNfkc = '';
  for (const ch of afterStrip) {
    const cp = ch.codePointAt(0) as number;
    if (UNUSUAL_WHITESPACE.has(cp)) {
      preNfkc += ' ';
      wsCount++;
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
      wsCount++;
    } else {
      out += QUOTE_DASH_FOLD.get(cp) ?? ch;
    }
  }
  if (wsCount > 0) warnings.push({ code: 'unusual_whitespace_replaced', count: wsCount });

  const matches = findInstructionLike(out);
  if (matches.length > 0) warnings.push({ code: 'instruction_like_text', matches });

  return { text: out, warnings };
}
