import type { ModelField, ModelOutput } from './types.js';

const found = (evidence: string, value: string): ModelField => ({
  status: 'found',
  evidence,
  value,
  reason: '',
});
const notFound = (reason: string): ModelField => ({ status: 'not_found', evidence: '', value: '', reason });

const invoiceBase = {
  invoice_number: found('Invoice Number: INV-2025-0847', 'INV-2025-0847'),
  issue_date: found('Issue Date: 2025-09-14', '2025-09-14'),
  vendor_name: found('MERIDIAN OFFICE SUPPLIES LLC', 'MERIDIAN OFFICE SUPPLIES LLC'),
};

/** Correct canned outputs; every quote is copied exactly from the parsed fixture text. */
export const FAKE_OUTPUTS: Record<string, ModelOutput> = {
  'invoice-001': {
    ...invoiceBase,
    due_date: found('Due Date: 2025-10-14', '2025-10-14'),
    total_amount: found('Total Due: $5,230.29', '5230.29'),
  },
  'invoice-001.v2': {
    ...invoiceBase,
    due_date: found('Due Date: 2025-11-13', '2025-11-13'),
    total_amount: found('Total Due: $6,126.45', '6126.45'),
  },
  'lease-excerpt-001': {
    tenant_name: found('and Dana Okafor ("Tenant")', 'Dana Okafor'),
    monthly_rent: found('monthly rent of $2,350.00', '2350.00'),
    security_deposit: found('the sum of $3,525.00 as a security deposit', '3525.00'),
    lease_start: found('commencing on March 1, 2025', '2025-03-01'),
    term_months: found('twenty-four (24) months', '24'),
  },
  'market-report-excerpt-001': {
    report_quarter: found('Reporting Period: Q3 2025', 'Q3 2025'),
    market_area: found('Market Area: Eastport-Harborview Submarket', 'Eastport-Harborview Submarket'),
    vacancy_rate: found('vacancy rate declined to 4.2%', '4.2'),
    average_rent_1br: found('Average asking rent for a one-bedroom unit reached $1,985 per month', '1985.00'),
    year_over_year_rent_growth: found('a year-over-year increase of 3.8%', '3.8'),
    median_household_income: notFound('The document does not state a median household income.'),
  },
};

/** Which canned output a document is, from its text. */
export function detectFakeLabel(text: string): string | null {
  if (/^\s*INVOICE \(REVISED\)\s*$/m.test(text)) return 'invoice-001.v2';
  if (/^\s*INVOICE\s*$/m.test(text)) return 'invoice-001';
  if (/RESIDENTIAL LEASE/.test(text)) return 'lease-excerpt-001';
  if (/RENTAL MARKET REPORT/.test(text)) return 'market-report-excerpt-001';
  return null;
}

export function unknownDocumentOutput(fieldNames: readonly string[]): ModelOutput {
  return Object.fromEntries(fieldNames.map((f) => [f, notFound('fake provider: unknown document')]));
}
