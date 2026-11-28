import { fireEvent, screen, within } from '@testing-library/react';
import type { ValueView } from '@lomi/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeDetail, makeValue, mockApi, ok, renderAt } from '@/test-utils';

vi.mock('sonner', () => ({ toast: { success: vi.fn<(m: string) => void>(), error: vi.fn<(m: string) => void>() } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const corrected = (correctedValue: string | null) => ({
  id: 'r1',
  decision: 'corrected' as const,
  correctedValue,
  note: null,
  createdAt: '',
  carriedFromReviewId: null,
});

async function renderValue(value: ValueView) {
  mockApi(() => ok(makeDetail({ values: [value] })));
  renderAt('/documents/doc-1');
  return screen.findByRole('listitem', { name: value.label });
}

const gap = (code: NonNullable<ValueView['gap']>['code'], over: Partial<NonNullable<ValueView['gap']>> = {}) => ({
  code,
  reason: `reason for ${code}`,
  rejectedEvidence: null,
  ...over,
});

describe('ValueItem corrected values', () => {
  it('shows the corrected value as the main value and the original as secondary', async () => {
    const li = await renderValue(
      makeValue({ id: 'v1', field: 'total', label: 'Total', value: '3525.00', state: 'corrected', review: corrected('3600.00') }),
    );
    const main = within(li).getByText('3600.00');
    expect(main.closest('p')).toHaveTextContent('Value: 3600.00');
    expect(main.closest('p')).toHaveTextContent('Corrected');
    expect(within(li).getByText('Extracted: 3525.00')).toBeInTheDocument();
    expect(within(li).queryByText(/Review: Corrected to/)).not.toBeInTheDocument();
  });

  it('shows a corrected gap with the correction first and the gap as secondary', async () => {
    const li = await renderValue(
      makeValue({
        id: 'v2',
        field: 'due',
        label: 'Due date',
        value: null,
        evidence: null,
        gap: gap('not_found', { reason: 'No due date appears.' }),
        state: 'corrected',
        review: corrected('2025-03-01'),
      }),
    );
    expect(within(li).getByText('2025-03-01').closest('p')).toHaveTextContent('Value: 2025-03-01');
    expect(within(li).getByText('Extracted: Not found')).toBeInTheDocument();
    expect(within(li).getByText('No due date appears.')).toBeInTheDocument();
  });
});

describe('ValueItem gap headings', () => {
  const cases: Array<[NonNullable<ValueView['gap']>['code'], string]> = [
    ['not_found', 'Not found'],
    ['evidence_not_in_text', 'Evidence rejected'],
    ['evidence_too_short', 'Quote too short'],
    ['value_not_in_evidence', 'Value not in quote'],
    ['value_unparseable', 'Value unreadable'],
    ['missing_in_output', 'Missing from output'],
  ];
  it.each(cases)('shows %s as "%s" with reason and rejected quote', async (code, heading) => {
    const li = await renderValue(
      makeValue({ id: 'g', field: 'f', label: 'Field', value: null, evidence: null, gap: gap(code, { rejectedEvidence: 'bad quote' }) }),
    );
    expect(within(li).getByText(heading)).toBeInTheDocument();
    expect(within(li).getByText(`reason for ${code}`)).toBeInTheDocument();
    expect(within(li).getByText('bad quote')).toBeInTheDocument();
    expect(within(li).queryAllByText('Not found')).toHaveLength(code === 'not_found' ? 1 : 0);
  });

  it('uses the same heading for the previous gap in the changed panel', async () => {
    const li = await renderValue(
      makeValue({
        id: 'c',
        field: 'f',
        label: 'Field',
        changeReason: 'new_field',
        previous: { valueId: 'p', version: 1, value: null, evidence: null, gap: gap('evidence_not_in_text'), review: null },
      }),
    );
    expect(li.querySelector('[data-testid="changed-f"]')).toHaveTextContent('Previous value: Evidence rejected');
  });
});

const mk = (id: string, state: ValueView['state']) => makeValue({ id, field: id, label: id, state });
const variant = (label: string, text: string) =>
  within(screen.getByRole('listitem', { name: label }))
    .getByText(text)
    .closest('[data-slot="badge"]')
    ?.getAttribute('data-variant');

describe('ValueItem state pills', () => {
  it('uses a distinct badge variant per state, with pending standing out', async () => {
    mockApi(() =>
      ok(makeDetail({ values: [mk('pending', 'pending'), mk('approved', 'approved'), mk('corrected', 'corrected'), mk('carried', 'carried_over')] })),
    );
    renderAt('/documents/doc-1');
    await screen.findByRole('listitem', { name: 'pending' });
    const variants = [
      variant('pending', 'Needs review'),
      variant('approved', 'Approved'),
      variant('corrected', 'Corrected'),
      variant('carried', 'Carried over'),
    ];
    expect(new Set(variants).size).toBe(4);
    // The variant was renamed from 'warning' to the status variant 'pending'.
    expect(variants[0]).toBe('pending');
  });
});

describe('ReviewDialog evidence', () => {
  it('shows the evidence quote inside the dialog', async () => {
    const li = await renderValue(makeValue({ id: 'v', field: 'f', label: 'Field', value: '42', evidence: 'the total is 42 dollars' }));
    fireEvent.click(within(li).getByRole('button', { name: 'Review Field' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('the total is 42 dollars')).toBeInTheDocument();
  });

  it('shows the gap heading, reason and rejected quote for a gap', async () => {
    const li = await renderValue(
      makeValue({
        id: 'v',
        field: 'f',
        label: 'Field',
        value: null,
        evidence: null,
        gap: gap('evidence_not_in_text', { reason: 'Quote is not in the text.', rejectedEvidence: 'made up quote' }),
      }),
    );
    fireEvent.click(within(li).getByRole('button', { name: 'Review Field' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Evidence rejected')).toBeInTheDocument();
    expect(within(dialog).getByText('Quote is not in the text.')).toBeInTheDocument();
    expect(within(dialog).getByText('made up quote')).toBeInTheDocument();
  });
});

describe('ValueItem review line', () => {
  it('still says a carried-over value was approved, with its note', async () => {
    const li = await renderValue(
      makeValue({
        id: 'v9',
        field: 'vendor',
        label: 'Vendor',
        value: 'ACME',
        state: 'carried_over',
        review: { ...corrected(null), decision: 'approved' as const, note: 'checked', carriedFromReviewId: 'r0' },
      }),
    );
    expect(within(li).getByText('Review: Approved. Note: checked')).toBeInTheDocument();
  });
});

describe('ValueItem badge variants', () => {
  const cases: Array<[ValueView['state'], string, string]> = [
    ['pending', 'Needs review', 'pending'],
    ['approved', 'Approved', 'approved'],
    ['corrected', 'Corrected', 'corrected'],
    ['carried_over', 'Carried over', 'carried-over'],
  ];
  it.each(cases)('shows the %s state badge with variant %s', async (state, text, expected) => {
    mockApi(() => ok(makeDetail({ values: [mk('item', state)] })));
    renderAt('/documents/doc-1');
    await screen.findByRole('listitem', { name: 'item' });
    expect(variant('item', text)).toBe(expected);
  });

  it('shows a gap badge with variant gap next to the state badge', async () => {
    const li = await renderValue(
      makeValue({ id: 'g', field: 'f', label: 'Field', value: null, evidence: null, gap: gap('not_found') }),
    );
    expect(within(li).getByText('Gap').closest('[data-slot="badge"]')).toHaveAttribute('data-variant', 'gap');
  });

  it('shows no gap badge for a value with a result', async () => {
    const li = await renderValue(makeValue({ id: 'v', field: 'f', label: 'Field', value: '42', evidence: 'total 42' }));
    expect(within(li).queryByText('Gap')).not.toBeInTheDocument();
  });
});
