import { describe, expect, it } from 'vitest';
import { collapseWhitespace, findEvidence, normaliseText, rangesOverlap } from '../src/index.js';
import { fixtureText } from './helpers.js';

const lease = fixtureText('lease-excerpt-001');
const v1 = fixtureText('invoice-001');
const v2 = fixtureText('invoice-001.v2');

function matches(text: string, q: string) {
  const r = findEvidence(text, q);
  if (!r.ok) throw new Error(r.reason);
  return r.matches;
}

describe('findEvidence', () => {
  it('matches across a line break and the slice contains the newline', () => {
    const [m] = matches(lease, 'twenty-four (24) months');
    expect(m?.slice).toBe('twenty-four (24)\nmonths');
  });
  it('2025-09-14 occurs twice in v2 and once in v1', () => {
    expect(matches(v2, '2025-09-14')).toHaveLength(2);
    expect(matches(v1, '2025-09-14')).toHaveLength(1);
  });
  it('respects token boundaries', () => {
    expect(findEvidence('Invoice INV-2025-0847 here', 'INV-2025-084')).toEqual({
      ok: false,
      reason: 'evidence_not_in_text',
    });
    expect(matches('Invoice INV-2025-0847 here', 'INV-2025-0847')).toHaveLength(1);
    expect(findEvidence('xabc def', 'abc')).toEqual({ ok: false, reason: 'evidence_not_in_text' });
    expect(findEvidence('abc defx', 'def')).toEqual({ ok: false, reason: 'evidence_not_in_text' });
  });
  it('does not apply boundaries to non-alphanumeric edges', () => {
    expect(matches('Total Due: $5,230.29', '$5,230.29')).toHaveLength(1);
    expect(matches('a$5,230.29 x', '$5,230.29')).toHaveLength(1);
    expect(findEvidence('$5,230.29x', '$5,230.29').ok).toBe(false);
  });
  it('too short', () => {
    expect(findEvidence(v1, 'ab')).toEqual({ ok: false, reason: 'evidence_too_short' });
    expect(findEvidence(v1, '  a b  ')).toEqual({ ok: false, reason: 'evidence_too_short' });
    expect(findEvidence(v1, '')).toEqual({ ok: false, reason: 'evidence_too_short' });
  });
  it('not found / no fuzzy matching', () => {
    expect(findEvidence(v1, 'Total Due: $9,999.00')).toEqual({ ok: false, reason: 'evidence_not_in_text' });
    expect(findEvidence(v1, 'total due: $5,230.29')).toEqual({ ok: false, reason: 'evidence_not_in_text' });
  });
  it('extra spaces and newlines in the quote still match', () => {
    const a = matches(v1, '  Total   Due:\n$5,230.29 ');
    expect(a).toHaveLength(1);
    expect(a[0]?.slice).toBe('Total Due: $5,230.29');
  });
  it('maps offsets exactly, trimmed at non-space chars', () => {
    const text = 'x   foo \n\n  bar   baz';
    const [m] = matches(text, 'foo bar');
    expect(m?.slice).toBe('foo \n\n  bar');
    expect(text.slice(m?.start, m?.end)).toBe(m?.slice);
    for (const q of ['Total Due: $5,230.29', 'Due Date: 2025-10-14', 'Net 30']) {
      for (const mm of matches(v1, q)) expect(v1.slice(mm.start, mm.end)).toBe(mm.slice);
    }
  });
  it('finds overlapping occurrences', () => {
    expect(findEvidence('aaaa aaaa', 'aaa').ok).toBe(false); // boundaries rule out inner hits
    expect(matches('1.1.1.1', '1.1.1').map((m) => m.start)).toEqual([0, 2]);
    expect(matches('$$$$$ x', '$$$').map((m) => m.start)).toEqual([0, 1, 2]);
  });
  it('is unicode aware', () => {
    expect(findEvidence('éabc', 'abc').ok).toBe(false);
    expect(matches('日本 abc', 'abc')).toHaveLength(1);
  });
});

describe('helpers', () => {
  it('collapseWhitespace', () => {
    expect(collapseWhitespace('a \t\n b')).toBe('a b');
  });
  it('rangesOverlap is end-exclusive', () => {
    expect(rangesOverlap({ start: 0, end: 5 }, { start: 5, end: 8 })).toBe(false);
    expect(rangesOverlap({ start: 0, end: 5 }, { start: 4, end: 8 })).toBe(true);
  });

  it('a quote with curly quotes and an en dash is found in folded text, and the evidence is the slice of the parsed text', () => {
    const { text } = normaliseText('Tenant: \u201CAcme\u201D Ltd \u2014 term 2024\u20132025\nNext line');
    const quote = '\u201CAcme\u201D Ltd \u2014 term 2024\u20132025';
    const found = matches(text, quote);
    const expected = '"Acme" Ltd - term 2024-2025';
    expect(found).toHaveLength(1);
    expect(found[0]?.slice).toBe(expected);
    expect(found[0]?.start).toBe(text.indexOf(expected));
    expect(found[0]?.end).toBe(text.indexOf(expected) + expected.length);
    expect(text.slice(found[0]?.start, found[0]?.end)).toBe(expected);
  });
});
