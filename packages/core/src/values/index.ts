import type { FieldType } from '../registry/index.js';
import { QUOTE_DASH_FOLD } from '../text/tables.js';

export type CanonResult = { ok: true; value: string } | { ok: false };

const NOT_OK: CanonResult = { ok: false };
const good = (value: string): CanonResult => ({ ok: true, value });

// ---- decimal helpers (string math only, no floats) ----

interface Decimal {
  neg: boolean;
  int: string; // no leading zeros, at least "0"
  frac: string; // no trailing zeros, may be ""
}

const THOUSANDS = /^\d{1,3}(,\d{3})+$/;

/** Parse "-?digits(.digits)?" with optional valid thousands commas in the integer part. */
function parseDecimal(s: string, allowCommas: boolean): Decimal | null {
  const m = /^(-?)([\d,]+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const sign = m[1] ?? '';
  let int = m[2] ?? '';
  const frac = m[3] ?? '';
  if (int.includes(',')) {
    if (!allowCommas || !THOUSANDS.test(int)) return null;
    int = int.replace(/,/g, '');
  }
  if (int === '') return null;
  int = int.replace(/^0+(?=\d)/, '');
  const f = frac.replace(/0+$/, '');
  const zero = /^0*$/.test(int) && f === '';
  return { neg: sign === '-' && !zero, int, frac: f };
}

function formatDecimal(d: Decimal, minFrac = 0): string {
  const frac = d.frac.padEnd(minFrac, '0');
  return `${d.neg ? '-' : ''}${d.int}${frac ? `.${frac}` : ''}`;
}

function canonMoney(raw: string): CanonResult {
  let s = raw.trim();
  let neg = false;
  if (s.startsWith('-')) {
    neg = true;
    s = s.slice(1).trim();
  }
  if (s.startsWith('$')) s = s.slice(1).trim();
  const d = parseDecimal(s, true);
  if (!d) return NOT_OK;
  // Never round: more than 2 significant decimals is not a money value.
  if (d.frac.length > 2) return NOT_OK;
  if (neg) d.neg = !(d.int === '0' && d.frac === '');
  return good(formatDecimal(d, 2));
}

function canonNumber(raw: string, allowPercent: boolean): CanonResult {
  let s = raw.trim();
  if (allowPercent && s.endsWith('%')) s = s.slice(0, -1).trim();
  const d = parseDecimal(s, false);
  if (!d) return NOT_OK;
  return good(formatDecimal(d));
}

function isRealIsoDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1] as number;
  return d <= days;
}

const EDGE_PUNCT = /^[\p{P}\s]+|[\p{P}\s]+$/gu;

function collapseSpaces(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function stripEdgePunctuation(raw: string): string {
  return collapseSpaces(collapseSpaces(raw).replace(EDGE_PUNCT, ''));
}

function comparableString(raw: string): string {
  return stripEdgePunctuation(raw).toLocaleLowerCase('en');
}

export function canonicalise(type: FieldType, raw: string): CanonResult {
  if (typeof raw !== 'string') return NOT_OK;
  switch (type) {
    case 'date': {
      const s = raw.trim();
      return isRealIsoDate(s) ? good(s) : NOT_OK;
    }
    case 'money':
      return canonMoney(raw);
    case 'number':
      return canonNumber(raw, false);
    case 'percent':
      return canonNumber(raw, true);
    case 'string': {
      if (comparableString(raw) === '') return NOT_OK;
      return good(collapseSpaces(raw));
    }
    default:
      return NOT_OK;
  }
}

export function valuesEqual(type: FieldType, a: string, b: string): boolean {
  const ca = canonicalise(type, a);
  const cb = canonicalise(type, b);
  if (!ca.ok || !cb.ok) return false;
  if (type === 'string') {
    return comparableString(ca.value) === comparableString(cb.value);
  }
  return ca.value === cb.value;
}

// ---- numbers in evidence ----

const NUMBER_IN_TEXT = /(?:(?<![\p{L}\p{N}])-)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/gu;

/** Every number in the text, canonical (no thousands separators, no trailing zeros). */
export function numbersInText(evidence: string): string[] {
  const out: string[] = [];
  for (const m of evidence.matchAll(NUMBER_IN_TEXT)) {
    const d = parseDecimal(m[0], true);
    if (d) out.push(formatDecimal(d));
  }
  return out;
}

// ---- dates in evidence ----

const MONTH_NUMBER: ReadonlyMap<string, number> = new Map<string, number>([
  ['january', 1], ['jan', 1],
  ['february', 2], ['feb', 2],
  ['march', 3], ['mar', 3],
  ['april', 4], ['apr', 4],
  ['may', 5],
  ['june', 6], ['jun', 6],
  ['july', 7], ['jul', 7],
  ['august', 8], ['aug', 8],
  ['september', 9], ['sept', 9], ['sep', 9],
  ['october', 10], ['oct', 10],
  ['november', 11], ['nov', 11],
  ['december', 12], ['dec', 12],
]);
const MONTH_WORD = [...MONTH_NUMBER.keys()].toSorted((a, b) => b.length - a.length).join('|');

// Year first (Y-M-D only): 2025-10-14, 2025-9-14, 2025/10/14, 2025.10.14.
const ISO_IN_TEXT = /(?<!\d)(\d{4})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)/g;
const MONTH_FIRST = new RegExp(
  `(?<![\\p{L}])(${MONTH_WORD})\\.?(?:\\s+|-)(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+|-)(\\d{4})(?!\\d)`,
  'giu',
);
const DAY_FIRST = new RegExp(
  `(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of\\s+|\\s+|-)(${MONTH_WORD})\\.?(?:,?\\s+|-)(\\d{4})(?!\\d)`,
  'giu',
);
const NUMERIC_DATE = /(?<!\d)(\d{1,2})([/.-])(\d{1,2})\2(\d{4})(?!\d)/g;

const pad = (n: number | string, width: number): string => String(n).padStart(width, '0');

/** Every real calendar date written in the text, as ISO YYYY-MM-DD. Ambiguous numeric dates yield both readings. */
export function datesInText(evidence: string): string[] {
  const out: string[] = [];
  const add = (y: string, m: number | string, d: number | string): void => {
    const iso = `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
    if (isRealIsoDate(iso)) out.push(iso);
  };
  for (const m of evidence.matchAll(ISO_IN_TEXT)) add(m[1] ?? '', m[3] ?? '', m[4] ?? '');
  for (const m of evidence.matchAll(MONTH_FIRST)) {
    add(m[3] ?? '', MONTH_NUMBER.get((m[1] ?? '').toLowerCase()) ?? 0, m[2] ?? '');
  }
  for (const m of evidence.matchAll(DAY_FIRST)) {
    add(m[3] ?? '', MONTH_NUMBER.get((m[2] ?? '').toLowerCase()) ?? 0, m[1] ?? '');
  }
  for (const m of evidence.matchAll(NUMERIC_DATE)) {
    add(m[4] ?? '', m[1] ?? '', m[3] ?? ''); // month first
    add(m[4] ?? '', m[3] ?? '', m[1] ?? ''); // day first
  }
  return out;
}

// ---- strings in evidence ----

function foldForCompare(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFKC')) {
    out += QUOTE_DASH_FOLD.get(ch.codePointAt(0) ?? -1) ?? ch;
  }
  return collapseSpaces(out).toLocaleLowerCase('en');
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/**
 * `needle` occurs in `haystack` and is not cut out of a longer word: the characters on either side of
 * the match are not letters or digits. A truncated value ("INV-2025-08" in "INV-2025-0847") is rejected.
 */
function containsAsTokens(haystack: string, needle: string): boolean {
  if (needle === '') return false;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + 1)) {
    const before = haystack[i - 1] ?? ' ';
    const after = haystack[i + needle.length] ?? ' ';
    if (!WORD_CHAR.test(before) && !WORD_CHAR.test(after)) return true;
  }
  return false;
}

export function valueInEvidence(type: FieldType, canonicalValue: string, evidence: string): boolean {
  if (type === 'date') return datesInText(evidence).includes(canonicalValue.trim());
  if (type === 'string') {
    const valueTokens = stripEdgePunctuation(foldForCompare(canonicalValue));
    return containsAsTokens(foldForCompare(evidence), valueTokens);
  }
  const stripped = canonicalValue.trim().replace(/^(-?)\$/, '$1').replace(/%$/, '');
  const d = parseDecimal(stripped, true);
  if (!d) return false;
  const target = formatDecimal(d);
  return numbersInText(evidence).includes(target);
}
