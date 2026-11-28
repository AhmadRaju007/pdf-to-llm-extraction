import { foldCharacters } from '../text/normalise.js';

export interface EvidenceMatch {
  start: number;
  end: number;
  slice: string;
}

export type EvidenceResult =
  | { ok: true; matches: EvidenceMatch[] }
  | { ok: false; reason: 'evidence_too_short' | 'evidence_not_in_text' };

export const MIN_EVIDENCE_CHARS = 3;

export function collapseWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ');
}

export function rangesOverlap(
  a: { start: number; end: number },
  b: { start: number; end: number },
): boolean {
  return a.start < b.end && b.start < a.end;
}

const WORD = /[\p{L}\p{N}]/u;
const isWord = (c: string | undefined): boolean => c !== undefined && WORD.test(c);

/** Code point ending just before index i (handles surrogate pairs). */
function codePointBefore(s: string, i: number): string | undefined {
  if (i <= 0) return undefined;
  const lo = s.charCodeAt(i - 1);
  if (lo >= 0xdc00 && lo <= 0xdfff && i >= 2) {
    const hi = s.charCodeAt(i - 2);
    if (hi >= 0xd800 && hi <= 0xdbff) return s.slice(i - 2, i);
  }
  return s[i - 1];
}

function codePointAt(s: string, i: number): string | undefined {
  if (i >= s.length) return undefined;
  const cp = s.codePointAt(i);
  return cp === undefined ? undefined : String.fromCodePoint(cp);
}

/** Collapsed text plus, for each collapsed char, its original offset. */
function collapseWithMap(text: string): { collapsed: string; map: number[] } {
  let collapsed = '';
  const map: number[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i] as string;
    if (/\s/.test(ch)) {
      let j = i;
      while (j < text.length && /\s/.test(text[j] as string)) j++;
      collapsed += ' ';
      map.push(i);
      i = j;
    } else {
      collapsed += ch;
      map.push(i);
      i++;
    }
  }
  return { collapsed, map };
}

export function findEvidence(text: string, quote: string): EvidenceResult {
  const q = collapseWhitespace(foldCharacters(quote)).trim();
  if (q.replace(/\s/g, '').length < MIN_EVIDENCE_CHARS) {
    return { ok: false, reason: 'evidence_too_short' };
  }
  const { collapsed, map } = collapseWithMap(text);
  const needStart = isWord(codePointAt(q, 0));
  const needEnd = isWord(codePointBefore(q, q.length));
  const matches: EvidenceMatch[] = [];
  let from = 0;
  for (;;) {
    const idx = collapsed.indexOf(q, from);
    if (idx === -1) break;
    from = idx + 1;
    const endIdx = idx + q.length; // exclusive, collapsed
    if (needStart && isWord(codePointBefore(collapsed, idx))) continue;
    if (needEnd && isWord(codePointAt(collapsed, endIdx))) continue;
    const start = map[idx] as number;
    // last matched collapsed char maps to the start of its original run; a
    // non-space last char is a single original char.
    const end = (map[endIdx - 1] as number) + 1;
    matches.push({ start, end, slice: text.slice(start, end) });
  }
  if (matches.length === 0) return { ok: false, reason: 'evidence_not_in_text' };
  return { ok: true, matches };
}
