import { describe, expect, it } from 'vitest';
import { canonicalise, datesInText, numbersInText, valueInEvidence, valuesEqual } from '../src/index.js';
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
  ['string', '  Q3 2025. ', 'Q3 2025.'],
  ['string', 'Acme   Corp,', 'Acme Corp,'],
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

  it('a string value is stored as typed: trailing punctuation is kept', () => {
    expect(canonicalise('string', '  Acme   Inc. ')).toEqual({ ok: true, value: 'Acme Inc.' });
  });

  it('string comparison ignores edge punctuation and case', () => {
    expect(valuesEqual('string', 'Acme Inc.', 'acme inc')).toBe(true);
    expect(valuesEqual('string', '"Acme Inc"', 'ACME INC,')).toBe(true);
    expect(valuesEqual('string', 'Acme Inc.', 'Acme Ltd.')).toBe(false);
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
});

const ok = (value: string, quote: string): boolean => valueInEvidence('date', value, quote);

describe('valueInEvidence: dates', () => {
  it.each([
    ['2025-09-14', 'Issue Date: 2025-09-14'],
    ['2025-03-01', 'commencing on March 1, 2025'],
    ['2025-03-01', 'commencing on March 1 2025'],
    ['2025-03-01', 'on 1 March 2025 and'],
    ['2025-03-01', 'on Mar 1, 2025'],
    ['2025-03-01', 'on Mar. 1, 2025'],
    ['2025-03-01', 'on MARCH 1st, 2025'],
    ['2025-03-02', 'on 2nd March 2025'],
    ['2025-03-03', 'on march 3rd, 2025'],
    ['2025-03-04', 'on Mar 4th, 2025'],
    ['2025-09-14', 'on Sept 14, 2025'],
    ['2025-09-14', 'on Sept. 14, 2025'],
    ['2025-09-14', 'on 14 SEPTEMBER 2025'],
  ])('recognises %s in %j', (value, quote) => {
    expect(ok(value, quote)).toBe(true);
  });
  it('accepts either reading of an ambiguous numeric date', () => {
    expect(ok('2025-03-01', 'due 03/01/2025')).toBe(true);
    expect(ok('2025-01-03', 'due 03/01/2025')).toBe(true);
    expect(ok('2025-03-01', 'due 3-1-2025')).toBe(true);
    expect(ok('2025-01-03', 'due 3-1-2025')).toBe(true);
    expect(ok('2025-03-01', 'due 01.03.2025')).toBe(true);
    expect(ok('2025-01-03', 'due 01.03.2025')).toBe(true);
    expect(ok('2025-04-01', 'due 03/01/2025')).toBe(false);
  });
  it('rejects a date that is not in the quote', () => {
    expect(ok('2025-01-01', 'Issue Date: 2025-09-14')).toBe(false);
    expect(ok('2025-04-01', 'commencing on March 1, 2025')).toBe(false);
    expect(ok('2024-03-01', 'commencing on March 1, 2025')).toBe(false);
  });
  it('does not count impossible calendar dates', () => {
    expect(ok('2025-02-30', 'on February 30, 2025')).toBe(false);
    expect(ok('2025-02-30', 'on 2025-02-30')).toBe(false);
    expect(ok('2025-13-01', 'on 13/01/2025 or 2025-13-01')).toBe(false);
  });
  it('does not recognise two-digit years', () => {
    expect(ok('2025-03-01', 'on 03/01/25')).toBe(false);
    expect(ok('2025-03-01', 'on March 1, 25')).toBe(false);
  });
  it.each([
    ['2025-10-14', 'due 14-Oct-2025'],
    ['2025-10-14', 'due 14-October-2025'],
    ['2025-10-14', 'due Oct-14-2025'],
    ['2025-10-14', 'due 14th of October 2025'],
    ['2025-10-14', 'due 14 of Oct 2025'],
    ['2025-10-14', 'due 2025/10/14'],
    ['2025-10-14', 'due 2025.10.14'],
    ['2025-09-14', 'due 2025-9-14'],
    ['2025-09-04', 'due 2025-09-4'],
  ])('reads %s in %j', (value, quote) => {
    expect(ok(value, quote)).toBe(true);
  });
  it.each([
    ['2025-10-15', 'due 14-Oct-2025'],
    ['2025-10-15', 'due 14-October-2025'],
    ['2025-10-15', 'due Oct-14-2025'],
    ['2025-10-15', 'due 14th of October 2025'],
    ['2025-10-15', 'due 2025/10/14'],
    ['2025-10-15', 'due 2025.10.14'],
    ['2025-09-15', 'due 2025-9-14'],
  ])('does not read %s in %j', (value, quote) => {
    expect(ok(value, quote)).toBe(false);
  });
  it('reads a year-first numeric date only as Y-M-D', () => {
    expect(ok('2025-03-01', 'due 2025/03/01')).toBe(true);
    expect(ok('2025-01-03', 'due 2025/03/01')).toBe(false);
    expect(ok('2025-01-03', 'due 2025.03.01')).toBe(false);
  });
  it('does not read new forms glued to digits or impossible dates', () => {
    expect(ok('2025-10-14', 'due 12025/10/14')).toBe(false);
    expect(ok('2025-10-14', 'due 2025/10/145')).toBe(false);
    expect(ok('2025-02-30', 'due 2025/02/30')).toBe(false);
    expect(ok('2025-02-30', 'due 30-Feb-2025')).toBe(false);
  });
  it('yields nothing for a two-digit year such as 10/14/25', () => {
    expect(datesInText('due 10/14/25')).toEqual([]);
    expect(datesInText('due 14-Oct-25')).toEqual([]);
  });
  it('accepts the value when it is the second date in the quote', () => {
    expect(ok('2025-10-14', 'from 2025-09-14 until October 14, 2025')).toBe(true);
    expect(ok('2025-09-14', 'from 2025-09-14 until October 14, 2025')).toBe(true);
    expect(ok('2025-11-14', 'from 2025-09-14 until October 14, 2025')).toBe(false);
  });
});

const okStr = (value: string, quote: string): boolean => valueInEvidence('string', value, quote);

describe('valueInEvidence: strings', () => {
  it('finds the value as a substring of the quote', () => {
    expect(okStr('INV-2025-0847', 'Invoice Number: INV-2025-0847')).toBe(true);
    expect(okStr('Eastport-Harborview Submarket', 'Market Area: Eastport-Harborview Submarket')).toBe(true);
  });
  it('folds case', () => {
    expect(okStr('Meridian Office Supplies LLC', 'MERIDIAN OFFICE SUPPLIES LLC')).toBe(true);
  });
  it('folds curly and ASCII apostrophes and dashes both ways', () => {
    expect(okStr("O'Brien", 'Tenant: O\u2019Brien Holdings')).toBe(true);
    expect(okStr('O\u2019Brien', "Tenant: O'Brien Holdings")).toBe(true);
    expect(okStr('Eastport-Harborview', 'Eastport\u2013Harborview Submarket')).toBe(true);
    expect(okStr('Dana Okafor ("Tenant")', 'and Dana Okafor (\u201cTenant\u201d).')).toBe(true);
  });
  it('collapses whitespace and line breaks inside the quote', () => {
    expect(okStr('Harborview Residential LP', 'between Harborview\nResidential LP ("Landlord")')).toBe(true);
    expect(okStr('Harborview  Residential LP', 'between Harborview\n  Residential LP')).toBe(true);
  });
  it('applies NFKC', () => {
    expect(okStr('Office', 'The \uFB01rst Office')).toBe(true);
    expect(okStr('first', 'The \uFB01rst Office')).toBe(true);
  });
  it('matches whole tokens only, so a truncated value is rejected', () => {
    expect(okStr('INV-2025-08', 'Invoice Number: INV-2025-0847')).toBe(false);
    expect(okStr('Office Suppl', 'MERIDIAN OFFICE SUPPLIES LLC')).toBe(false);
    expect(okStr('ERIDIAN OFFICE', 'MERIDIAN OFFICE SUPPLIES LLC')).toBe(false);
    expect(okStr('Q3 202', 'Reporting Period: Q3 2025')).toBe(false);
    expect(okStr('Office Supplies', 'MERIDIAN OFFICE SUPPLIES LLC')).toBe(true);
    expect(okStr('Dana Okafor', 'Dana Okafor ("Tenant")')).toBe(true);
  });
  it('rejects a value that is not in the quote, with no fuzzy matching', () => {
    expect(okStr('ACME CORP', 'MERIDIAN OFFICE SUPPLIES LLC')).toBe(false);
    expect(okStr('INV-2025-0848', 'Invoice Number: INV-2025-0847')).toBe(false);
    expect(okStr('Meridian Office Supply', 'MERIDIAN OFFICE SUPPLIES LLC')).toBe(false);
    expect(okStr('Meridian Offices', 'MERIDIAN OFFICE SUPPLIES LLC')).toBe(false);
  });

  it('accepts a value with a trailing period against evidence without it, and the reverse', () => {
    expect(okStr('Acme Inc.', 'Vendor: Acme Inc, Springfield')).toBe(true);
    expect(okStr('Acme Inc.', 'Vendor: Acme Inc')).toBe(true);
    expect(okStr('Acme Inc', 'Vendor: Acme Inc.')).toBe(true);
  });
});
