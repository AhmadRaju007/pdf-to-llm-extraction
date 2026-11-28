import { describe, expect, it } from 'vitest';
import { canonicalise, numbersInText, valueInEvidence, valuesEqual } from '../src/index.js';
import type { FieldType } from '../src/index.js';

const table: [FieldType, string, string | null][] = [
  ['money', '$5,230.29', '5230.29'],
  ['money', '2350', '2350.00'],
  ['money', ' $1,985 ', '1985.00'],
  ['money', '1985.5', '1985.50'],
  ['money', '2350.000', '2350.00'],
  ['money', '-$12.5', '-12.50'],
  ['money', '12.345', null],
  ['money', '1,23,4', null],
  ['money', 'abc', null],
  ['money', '', null],
  ['money', '$', null],
  ['number', '24', '24'],
  ['number', '24.50', '24.5'],
  ['number', '024', '24'],
  ['number', 'twenty-four', null],
  ['number', '1,000', null],
  ['percent', '4.2%', '4.2'],
  ['percent', '3.80', '3.8'],
  ['percent', '4.2 %', '4.2'],
  ['percent', 'about 4%', null],
  ['date', '2025-09-14', '2025-09-14'],
  ['date', '2025-02-30', null],
  ['date', '2024-02-29', '2024-02-29'],
  ['date', '2025-02-29', null],
  ['date', 'March 1, 2025', null],
  ['date', '2025-13-01', null],
  ['string', '  Q3 2025. ', 'Q3 2025'],
  ['string', 'Acme   Corp,', 'Acme Corp'],
  ['string', 'Inner, punct. stays', 'Inner, punct. stays'],
  ['string', ' . ', null],
  ['string', '', null],
];

describe('canonicalise', () => {
  it.each(table)('%s %j -> %j', (type, raw, expected) => {
    const r = canonicalise(type, raw);
    expect(r).toEqual(expected === null ? { ok: false } : { ok: true, value: expected });
  });
  it('never throws on odd input', () => {
    expect(canonicalise('money', undefined as unknown as string)).toEqual({ ok: false });
  });
});

describe('valuesEqual', () => {
  it('compares canonical forms', () => {
    expect(valuesEqual('money', '$2,350', '2350.00')).toBe(true);
    expect(valuesEqual('money', '2350', '2351')).toBe(false);
    expect(valuesEqual('percent', '4.20%', '4.2')).toBe(true);
    expect(valuesEqual('string', ' meridian  office. ', 'MERIDIAN OFFICE')).toBe(true);
    expect(valuesEqual('date', '2025-02-30', '2025-02-30')).toBe(false);
  });
});

describe('numbersInText / valueInEvidence', () => {
  it('extracts canonical numbers', () => {
    expect(numbersInText('Total Due: $5,230.29')).toEqual(['5230.29']);
    expect(numbersInText('declined to 4.2%, down from')).toEqual(['4.2']);
    expect(numbersInText('twenty-four (24)\nmonths')).toEqual(['24']);
    expect(numbersInText('rent of $2,350.00, due')).toEqual(['2350']);
    expect(numbersInText('1,985 and 12 and -3.50')).toEqual(['1985', '12', '-3.5']);
    expect(numbersInText('INV-2025-0847')).toEqual(['2025', '847']);
  });
  it('checks numeric values', () => {
    expect(valueInEvidence('money', '5230.29', 'Total Due: $5,230.29')).toBe(true);
    expect(valueInEvidence('percent', '4.9', 'declined to 4.2%, down from')).toBe(false);
    expect(valueInEvidence('percent', '4.2', 'declined to 4.2%, down from')).toBe(true);
    expect(valueInEvidence('money', '2350.00', 'rent of $2,350.00, due')).toBe(true);
    expect(valueInEvidence('money', '1985.00', 'reached $1,985 per month')).toBe(true);
    expect(valueInEvidence('number', '24', 'twenty-four (24)\nmonths')).toBe(true);
    expect(valueInEvidence('money', '235.00', 'rent of $2,350.00')).toBe(false);
  });
  it('other types are not number-checked', () => {
    expect(valueInEvidence('date', '2025-03-01', 'March 1, 2025')).toBe(true);
    expect(valueInEvidence('string', 'x', 'y')).toBe(true);
  });
});
