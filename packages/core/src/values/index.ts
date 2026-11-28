import type { FieldType } from '../registry/index.js';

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

function normaliseString(raw: string): string {
  return raw.replace(/\s+/g, ' ').replace(EDGE_PUNCT, '').replace(/\s+/g, ' ').trim();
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
      const s = normaliseString(raw);
      return s === '' ? NOT_OK : good(s);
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
    return ca.value.toLocaleLowerCase('en') === cb.value.toLocaleLowerCase('en');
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

export function valueInEvidence(type: FieldType, canonicalValue: string, evidence: string): boolean {
  if (type !== 'money' && type !== 'number' && type !== 'percent') return true;
  const stripped = canonicalValue.trim().replace(/^(-?)\$/, '$1').replace(/%$/, '');
  const d = parseDecimal(stripped, true);
  if (!d) return false;
  const target = formatDecimal(d);
  return numbersInText(evidence).includes(target);
}
