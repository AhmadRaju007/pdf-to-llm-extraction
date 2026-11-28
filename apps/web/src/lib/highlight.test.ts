import { describe, expect, it } from 'vitest';
import lease from '../../../../packages/core/test/fixtures-text/lease-excerpt-001.txt?raw';
import invoice from '../../../../packages/core/test/fixtures-text/invoice-001.txt?raw';
import { splitHighlight } from './highlight';

describe('splitHighlight with real fixture text', () => {
  it('highlights the lease quote that spans a newline', () => {
    const quote = 'twenty-four (24)\nmonths';
    const start = lease.indexOf(quote);
    expect(start).toBeGreaterThan(0);
    const [before, mark, after] = splitHighlight(lease, start, start + quote.length);
    expect(mark).toBe(quote);
    expect(mark).toContain('\n');
    expect(before + mark + after).toBe(lease);
    expect(before.endsWith('shall be ')).toBe(true);
    expect(after.startsWith(', commencing')).toBe(true);
  });

  it('highlights a quote from the invoice', () => {
    const quote = invoice.slice(10, 25);
    const [before, mark, after] = splitHighlight(invoice, 10, 25);
    expect(mark).toBe(quote);
    expect(before).toBe(invoice.slice(0, 10));
    expect(after).toBe(invoice.slice(25));
  });
});

describe('splitHighlight with bad offsets', () => {
  const text = 'hello world';
  const none = [text, '', ''];

  it.each([
    ['null start', null, 5],
    ['null end', 0, null],
    ['undefined', undefined, undefined],
    ['negative start', -1, 5],
    ['end past the text', 3, 999],
    ['start past the text', 50, 60],
    ['reversed', 8, 2],
    ['empty range', 4, 4],
    ['non-integer', 1.5, 4],
    ['NaN', Number.NaN, 4],
  ])('returns no highlight for %s', (_name, start, end) => {
    expect(() => splitHighlight(text, start, end)).not.toThrow();
    expect(splitHighlight(text, start, end)).toEqual(none);
  });

  it('handles empty text', () => {
    expect(splitHighlight('', 0, 1)).toEqual(['', '', '']);
  });

  it('splits an in-range slice at the exact boundaries', () => {
    expect(splitHighlight(text, 0, 5)).toEqual(['', 'hello', ' world']);
    expect(splitHighlight(text, 6, 11)).toEqual(['hello ', 'world', '']);
  });
});
