import expected from './expected-fields.json' with { type: 'json' };

export const DOCUMENT_TYPES = ['invoice', 'lease', 'market_report'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const FIELD_TYPES = ['string', 'date', 'money', 'number', 'percent'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldDef {
  field: string;
  type: FieldType;
  label: string;
  description: string;
}

const META: Record<string, { label: string; description: string }> = {
  invoice_number: {
    label: 'Invoice number',
    description:
      'The identifier of this invoice as printed on it, not a purchase order, customer, account or reference number of another document.',
  },
  issue_date: {
    label: 'Issue date',
    description:
      'The date this invoice was issued, not the due date, a payment date, or the date of an earlier or superseded version.',
  },
  due_date: {
    label: 'Due date',
    description:
      'The payment due date of this invoice, not the issue date or dates of earlier versions. Not a late-fee date or a payment-terms duration.',
  },
  vendor_name: {
    label: 'Vendor name',
    description:
      'The seller issuing the invoice, not the bill-to party, the customer or a payment processor.',
  },
  total_amount: {
    label: 'Total amount',
    description:
      'The final amount due on this invoice including tax, not a subtotal, tax line, unit price or late fee, and not a total from an earlier version.',
  },
  tenant_name: {
    label: 'Tenant name',
    description:
      'The tenant named as a party to the lease, not the landlord, a property manager or an additional occupant.',
  },
  monthly_rent: {
    label: 'Monthly rent',
    description:
      'The regular monthly rent payable under the lease, not late charges, fees, deposits or a prior or future rent amount.',
  },
  security_deposit: {
    label: 'Security deposit',
    description:
      'The security deposit amount the tenant must deposit, not monthly rent, late charges or other fees.',
  },
  lease_start: {
    label: 'Lease start date',
    description:
      'The lease commencement date, not the end date, the signing date or an earlier term.',
  },
  term_months: {
    label: 'Lease term (months)',
    description:
      'The initial term length of the lease in months, not a renewal or extension period and not a notice period.',
  },
  report_quarter: {
    label: 'Report quarter',
    description:
      'The reporting period the report covers, written like "Q3 2025", not a prior period or a forecast period.',
  },
  market_area: {
    label: 'Market area',
    description: 'The market or submarket the report covers, not a neighbouring area used for comparison.',
  },
  vacancy_rate: {
    label: 'Vacancy rate',
    description:
      'The vacancy rate for the current reporting period, not a prior period or a forecast.',
  },
  average_rent_1br: {
    label: 'Average rent (1BR)',
    description:
      'The average rent for one-bedroom units in the current reporting period, not other unit sizes, a prior period or a forecast.',
  },
  year_over_year_rent_growth: {
    label: 'Year-over-year rent growth',
    description:
      'The reported current year-over-year rent growth, not a forecast, a quarterly change or a prior period figure.',
  },
  median_household_income: {
    label: 'Median household income',
    description:
      'The median household income for the market area as reported, not average rent, a per-capita figure or a forecast.',
  },
};

function build(type: DocumentType): readonly FieldDef[] {
  return expected[type].map((f) => {
    const m = META[f.field];
    return {
      field: f.field,
      type: f.type as FieldType,
      label: m?.label ?? f.field,
      description: m?.description ?? '',
    };
  });
}

export const FIELD_REGISTRY: Record<DocumentType, readonly FieldDef[]> = {
  invoice: build('invoice'),
  lease: build('lease'),
  market_report: build('market_report'),
};

export function fieldsFor(type: DocumentType): readonly FieldDef[] {
  return FIELD_REGISTRY[type];
}

export function isDocumentType(x: unknown): x is DocumentType {
  return typeof x === 'string' && (DOCUMENT_TYPES as readonly string[]).includes(x);
}
