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
