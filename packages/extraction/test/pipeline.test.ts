import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildValues, fieldsFor } from '@lomi/core';
import type { DocumentType } from '@lomi/core';
import { describe, expect, it } from 'vitest';
import { parsePdf } from '../src/parse.js';
import { buildPrompt } from '../src/prompt.js';
import { buildOutputSchema } from '../src/schema.js';
import { createFakeExtractor } from '../src/llm/fake.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const CASES: Array<[string, DocumentType, Record<string, string | null>]> = [
  ['invoice-001', 'invoice', { invoice_number: 'INV-2025-0847', issue_date: '2025-09-14', due_date: '2025-10-14', vendor_name: 'MERIDIAN OFFICE SUPPLIES LLC', total_amount: '5230.29' }],
  ['invoice-001.v2', 'invoice', { invoice_number: 'INV-2025-0847', issue_date: '2025-09-14', due_date: '2025-11-13', vendor_name: 'MERIDIAN OFFICE SUPPLIES LLC', total_amount: '6126.45' }],
  ['lease-excerpt-001', 'lease', { tenant_name: 'Dana Okafor', monthly_rent: '2350.00', security_deposit: '3525.00', lease_start: '2025-03-01', term_months: '24' }],
  ['market-report-excerpt-001', 'market_report', { report_quarter: 'Q3 2025', market_area: 'Eastport-Harborview Submarket', vacancy_rate: '4.2', average_rent_1br: '1985.00', year_over_year_rent_growth: '3.8', median_household_income: null }],
];

async function run(label: string, type: DocumentType, mode: 'ok' | 'invent_quote' = 'ok') {
  const bytes = new Uint8Array(readFileSync(resolve(root, `fixtures/documents/${label}.pdf`)));
  const { text } = await parsePdf(bytes);
  const prompt = buildPrompt({ type, text });
  const { schema, schemaName } = buildOutputSchema(type);
  const res = await createFakeExtractor({ mode }).extract({
    label, text, ...prompt, schema, schemaName, signal: new AbortController().signal,
  });
  if (!res.ok) throw new Error(res.error.message);
  return buildValues(fieldsFor(type), res.output, text);
}

describe('pipeline (fake provider)', () => {
  it.each(CASES)('%s yields the expected values', async (label, type, expected) => {
    const drafts = await run(label, type);
    expect(Object.fromEntries(drafts.map((d) => [d.field, d.value]))).toEqual(expected);
    expect(Object.fromEntries(drafts.map((d) => [d.field, d.gapReasonCode]))).toEqual(
      Object.fromEntries(Object.entries(expected).map(([k, v]) => [k, v === null ? 'not_found' : null])),
    );
  });

  it('invent_quote on invoice v1 turns total_amount into an evidence_not_in_text gap', async () => {
    const drafts = await run('invoice-001', 'invoice', 'invent_quote');
    const total = drafts.find((d) => d.field === 'total_amount');
    expect(total?.value).toBeNull();
    expect(total?.gapReasonCode).toBe('evidence_not_in_text');
    expect(drafts.filter((d) => d.field !== 'total_amount').every((d) => d.value !== null)).toBe(true);
  });
});
