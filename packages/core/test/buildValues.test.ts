import { describe, expect, it } from 'vitest';
import { buildValues, fieldsFor } from '../src/index.js';
import type { ModelFieldOutput } from '../src/index.js';
import { fixtureText } from './helpers.js';

const found = (value: string, evidence: string): ModelFieldOutput => ({
  status: 'found',
  value,
  evidence,
  reason: '',
});
const notFound = (reason = ''): ModelFieldOutput => ({ status: 'not_found', value: '', evidence: '', reason });

const invoiceOut = {
  invoice_number: found('INV-2025-0847', 'Invoice Number: INV-2025-0847'),
  issue_date: found('2025-09-14', 'Issue Date: 2025-09-14'),
  due_date: found('2025-10-14', 'Due Date: 2025-10-14'),
  vendor_name: found('MERIDIAN OFFICE SUPPLIES LLC', 'MERIDIAN OFFICE SUPPLIES LLC'),
  total_amount: found('5230.29', 'Total Due: $5,230.29'),
};

describe('buildValues', () => {
  const text = fixtureText('invoice-001');
  const defs = fieldsFor('invoice');

  it('builds 5 found values for a correct invoice', () => {
    const d = buildValues(defs, invoiceOut, text);
    expect(d.map((x) => x.field)).toEqual(defs.map((x) => x.field));
    expect(d.map((x) => x.value)).toEqual([
      'INV-2025-0847',
      '2025-09-14',
      '2025-10-14',
      'MERIDIAN OFFICE SUPPLIES LLC',
      '5230.29',
    ]);
    for (const x of d) {
      expect(x.gapReasonCode).toBeNull();
      expect(text.slice(x.evidenceStart ?? -1, x.evidenceEnd ?? -1)).toBe(x.evidence);
    }
  });

  it('invented quote becomes a gap and keeps the rejected evidence', () => {
    const d = buildValues(defs, { ...invoiceOut, total_amount: found('9999.00', 'Total Due: $9,999.00') }, text);
    const t = d[4];
    expect(t).toMatchObject({
      value: null,
      evidence: null,
      gapReasonCode: 'evidence_not_in_text',
      rejectedEvidence: 'Total Due: $9,999.00',
      rawValue: '9999.00',
    });
    expect(t?.gapReason).toBeTruthy();
  });

  it('too short quote', () => {
    const d = buildValues(defs, { ...invoiceOut, due_date: found('2025-10-14', '14') }, text);
    expect(d[2]?.gapReasonCode).toBe('evidence_too_short');
    expect(d[2]?.gapReason).toBeTruthy();
  });

  it('missing key', () => {
    const { total_amount: _omit, ...rest } = invoiceOut;
    const d = buildValues(defs, rest, text);
    expect(d[4]).toMatchObject({ gapReasonCode: 'missing_in_output', value: null });
    expect(d[4]?.gapReason).toBeTruthy();
  });

  it('unparseable value keeps evidence slice and offsets', () => {
    const d = buildValues(defs, { ...invoiceOut, due_date: found('Oct 14', 'Due Date: 2025-10-14') }, text);
    expect(d[2]).toMatchObject({
      gapReasonCode: 'value_unparseable',
      value: null,
      evidence: 'Due Date: 2025-10-14',
      rawValue: 'Oct 14',
    });
    expect(d[2]?.evidenceStart).not.toBeNull();
  });

  it('not_found uses the model reason or a default', () => {
    const d = buildValues(defs, { ...invoiceOut, due_date: notFound('No due date.'), issue_date: notFound() }, text);
    expect(d[2]).toMatchObject({ gapReasonCode: 'not_found', gapReason: 'No due date.' });
    expect(d[1]?.gapReason).toBeTruthy();
  });

  it('vacancy_rate 4.9 quoting 4.2% is value_not_in_evidence', () => {
    const mr = fixtureText('market-report-excerpt-001');
    const d = buildValues(
      fieldsFor('market_report'),
      {
        vacancy_rate: found('4.9', 'declined to 4.2%'),
        median_household_income: notFound('Not in the report.'),
      },
      mr,
    );
    const vac = d.find((x) => x.field === 'vacancy_rate');
    expect(vac).toMatchObject({ gapReasonCode: 'value_not_in_evidence', value: null, rawValue: '4.9' });
    expect(vac?.evidence).toBe('declined to 4.2%');
    const inc = d.find((x) => x.field === 'median_household_income');
    expect(inc).toMatchObject({ gapReasonCode: 'not_found', value: null });
    expect(d.find((x) => x.field === 'report_quarter')?.gapReasonCode).toBe('missing_in_output');
  });

  it('lease term across a line break, and a date that is not number-checked', () => {
    const lease = fixtureText('lease-excerpt-001');
    const d = buildValues(
      fieldsFor('lease'),
      {
        term_months: found('24', 'twenty-four (24) months'),
        lease_start: found('2025-03-01', 'March 1, 2025'),
      },
      lease,
    );
    const term = d.find((x) => x.field === 'term_months');
    expect(term?.value).toBe('24');
    expect(term?.evidence).toContain('\n');
    expect(d.find((x) => x.field === 'lease_start')).toMatchObject({
      value: '2025-03-01',
      evidence: 'March 1, 2025',
      gapReasonCode: null,
    });
  });
});

describe('buildValues: string and date values are checked against their quote', () => {
  const invoice = fixtureText('invoice-001');
  const lease = fixtureText('lease-excerpt-001');
  const market = fixtureText('market-report-excerpt-001');

  const cases: Array<{
    name: string;
    doc: 'invoice' | 'lease' | 'market';
    field: string;
    quote: string;
    value: string;
  }> = [
    { name: 'invoice_number', doc: 'invoice', field: 'invoice_number', quote: 'Invoice Number: INV-2025-0847', value: 'INV-2025-9999' },
    { name: 'issue_date', doc: 'invoice', field: 'issue_date', quote: 'Issue Date: 2025-09-14', value: '2025-01-01' },
    { name: 'due_date', doc: 'invoice', field: 'due_date', quote: 'Due Date: 2025-10-14', value: '2025-12-31' },
    { name: 'vendor_name', doc: 'invoice', field: 'vendor_name', quote: 'MERIDIAN OFFICE SUPPLIES LLC', value: 'ACME CORP' },
    { name: 'tenant_name', doc: 'lease', field: 'tenant_name', quote: 'and Dana Okafor ("Tenant")', value: 'John Smith' },
    { name: 'lease_start', doc: 'lease', field: 'lease_start', quote: 'commencing on March 1, 2025', value: '2025-04-01' },
    { name: 'report_quarter', doc: 'market', field: 'report_quarter', quote: 'Reporting Period: Q3 2025', value: 'Q4 2025' },
    { name: 'market_area', doc: 'market', field: 'market_area', quote: 'Market Area: Eastport-Harborview Submarket', value: 'Downtown' },
  ];
  const docs = {
    invoice: { text: invoice, type: 'invoice' as const },
    lease: { text: lease, type: 'lease' as const },
    market: { text: market, type: 'market_report' as const },
  };

  it.each(cases)('$name: a real quote with an unrelated value is a gap, quote still anchored', (c) => {
    const { text, type } = docs[c.doc];
    const d = buildValues(fieldsFor(type), { [c.field]: found(c.value, c.quote) }, text).find(
      (x) => x.field === c.field,
    );
    const start = text.indexOf(c.quote);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(d).toMatchObject({
      value: null,
      gapReasonCode: 'value_not_in_evidence',
      evidence: c.quote,
      evidenceStart: start,
      evidenceEnd: start + c.quote.length,
      rawValue: c.value,
    });
    expect(d?.gapReason).toBeTruthy();
  });

  it('finds all 5 invoice values on the real text', () => {
    const d = buildValues(fieldsFor('invoice'), invoiceOut, invoice);
    expect(d.map((x) => [x.field, x.value, x.gapReasonCode])).toEqual([
      ['invoice_number', 'INV-2025-0847', null],
      ['issue_date', '2025-09-14', null],
      ['due_date', '2025-10-14', null],
      ['vendor_name', 'MERIDIAN OFFICE SUPPLIES LLC', null],
      ['total_amount', '5230.29', null],
    ]);
  });

  it('finds all 5 lease values on the real text, with the quotes the live model gave', () => {
    const d = buildValues(
      fieldsFor('lease'),
      {
        tenant_name: found('Dana Okafor', 'Residential LP ("Landlord") and Dana Okafor ("Tenant").'),
        monthly_rent: found('2350.00', 'Tenant shall pay Landlord monthly rent of $2,350.00'),
        security_deposit: found('3525.00', 'deposit with Landlord the sum of $3,525.00 as a security deposit'),
        lease_start: found('2025-03-01', 'commencing on March 1, 2025'),
        term_months: found('24', 'The initial term of this Lease shall be twenty-four (24)\nmonths'),
      },
      lease,
    );
    expect(d.map((x) => [x.field, x.value, x.gapReasonCode])).toEqual([
      ['tenant_name', 'Dana Okafor', null],
      ['monthly_rent', '2350.00', null],
      ['security_deposit', '3525.00', null],
      ['lease_start', '2025-03-01', null],
      ['term_months', '24', null],
    ]);
  });

  it('finds the market report values and keeps median_household_income a gap', () => {
    const d = buildValues(
      fieldsFor('market_report'),
      {
        report_quarter: found('Q3 2025', 'Reporting Period: Q3 2025'),
        market_area: found('Eastport-Harborview Submarket', 'Market Area: Eastport-Harborview Submarket'),
        vacancy_rate: found('4.2', 'The overall vacancy rate declined to 4.2%'),
        average_rent_1br: found('1985.00', 'Average asking rent for a one-bedroom unit reached $1,985 per month'),
        year_over_year_rent_growth: found('3.8', 'a year-over-year increase of 3.8%'),
        median_household_income: notFound('The document does not state a median household income.'),
      },
      market,
    );
    expect(d.map((x) => [x.field, x.value, x.gapReasonCode])).toEqual([
      ['report_quarter', 'Q3 2025', null],
      ['market_area', 'Eastport-Harborview Submarket', null],
      ['vacancy_rate', '4.2', null],
      ['average_rent_1br', '1985.00', null],
      ['year_over_year_rent_growth', '3.8', null],
      ['median_household_income', null, 'not_found'],
    ]);
  });
});
