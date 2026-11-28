import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ValueView } from '@lomi/core';
import { ERROR_MESSAGES } from '@lomi/core';
import { setTestViewportWidth } from '@/test/viewport';
import { fail, makeDetail, makeValue, mockApi, ok, renderAt } from '@/test-utils';

vi.mock('sonner', () => ({ toast: { success: vi.fn<(m: string) => void>(), error: vi.fn<(m: string) => void>() } }));
import { toast } from 'sonner';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  setTestViewportWidth(1280);
});

const GAP_VALUE = {
  field: 'penalty',
  label: 'Penalty',
  value: null,
  evidence: null,
  gap: { code: 'not_found' as const, reason: 'not found', rejectedEvidence: null },
};

function pendingValues(): ValueView[] {
  return [
    makeValue({ id: 'v-total', field: 'total', label: 'Total', value: '100.00', evidence: 'Total 100.00', changeReason: 'value_changed', previous: { valueId: 'prev-total', version: 1, value: '90.00', evidence: 'Total 90.00', gap: null, review: null } }),
    makeValue({ id: 'v-due', field: 'due', label: 'Due date', value: '2025-01-05', evidence: 'Due 2025-01-05' }),
    makeValue({ id: 'v-penalty', ...GAP_VALUE }),
    makeValue({ id: 'v-vendor', field: 'vendor', label: 'Vendor', value: 'Acme', evidence: 'Acme', state: 'approved' }),
  ];
}

interface Options {
  values?: ValueView[];
  isCurrent?: boolean;
  onReview?: (valueId: string) => Response;
}

function serve(options: Options = {}) {
  const { values = pendingValues(), isCurrent = true, onReview = () => ok({}, 201) } = options;
  return mockApi((url, init) => {
    const reviewMatch = /\/values\/([^/]+)\/review$/.exec(url.pathname);
    if (init?.method === 'POST' && reviewMatch?.[1]) return onReview(reviewMatch[1]);
    return ok(makeDetail({ values, isCurrent }));
  });
}

function reviewPosts(spy: ReturnType<typeof serve>) {
  return spy.mock.calls
    .filter((call) => call[1]?.method === 'POST')
    .map((call) => ({ path: new URL(String(call[0])).pathname, body: JSON.parse(String(call[1]?.body)) as unknown }));
}

function detailGets(spy: ReturnType<typeof serve>) {
  return spy.mock.calls.filter((call) => call[1]?.method === undefined && new URL(String(call[0])).pathname.endsWith('/documents/doc-1'));
}

async function renderPage(options: Options = {}, path = '/documents/doc-1') {
  const spy = serve(options);
  renderAt(path);
  await screen.findByRole('list', { name: 'Values' });
  return spy;
}

async function openDialog() {
  fireEvent.click(screen.getByRole('button', { name: 'Approve all pending' }));
  return screen.findByRole('dialog', { name: 'Approve pending values' });
}

function checkbox(dialog: HTMLElement, name: RegExp) {
  return within(dialog).getByRole('checkbox', { name });
}

describe('Approve all pending button', () => {
  it('is shown on the current extracted version while values are pending', async () => {
    await renderPage();
    expect(screen.getByRole('button', { name: 'Approve all pending' })).toBeInTheDocument();
  });

  it('is hidden on an older version', async () => {
    await renderPage({ isCurrent: false }, '/documents/doc-1?version=1');
    expect(screen.queryByRole('button', { name: 'Approve all pending' })).not.toBeInTheDocument();
  });

  it('is hidden when nothing is pending', async () => {
    await renderPage({ values: [makeValue({ id: 'v-vendor', field: 'vendor', label: 'Vendor', state: 'approved' })] });
    expect(screen.queryByRole('button', { name: 'Approve all pending' })).not.toBeInTheDocument();
  });
});

describe('Approve pending values dialog', () => {
  it('lists the pending values in the panel order, with gaps unticked and the rest ticked', async () => {
    await renderPage();
    const dialog = await openDialog();
    const rows = within(dialog).getAllByRole('checkbox');
    expect(rows).toHaveLength(3);
    expect(checkbox(dialog, /Total/)).toBeChecked();
    expect(checkbox(dialog, /Due date/)).toBeChecked();
    expect(checkbox(dialog, /Penalty/)).not.toBeChecked();
    expect(within(dialog).queryByRole('checkbox', { name: /Vendor/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText('Changed since v1')).toBeInTheDocument();
    expect(within(dialog).getByText('No value')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Approve 2 values' })).toBeEnabled();
  });

  it('Select all ticks every row and Clear unticks them, with a live count and a disabled submit at zero', async () => {
    await renderPage();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Select all' }));
    expect(within(dialog).getByText('3 of 3 selected')).toBeInTheDocument();
    expect(checkbox(dialog, /Penalty/)).toBeChecked();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear' }));
    expect(within(dialog).getByText('0 of 3 selected')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Approve 0 values' })).toBeDisabled();
  });

  it('posts one approved decision per ticked value in order, refetches the document once, toasts and closes', async () => {
    const spy = await renderPage();
    const getsBefore = detailGets(spy).length;
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve 2 values' }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Approved 2 values.', expect.anything()));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(reviewPosts(spy)).toEqual([
      { path: '/values/v-total/review', body: { decision: 'approved' } },
      { path: '/values/v-due/review', body: { decision: 'approved' } },
    ]);
    expect(detailGets(spy).length - getsBefore).toBe(1);
  });

  it('says "Approved 1 value." for a single value', async () => {
    await renderPage();
    const dialog = await openDialog();
    fireEvent.click(checkbox(dialog, /Due date/));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve 1 value' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Approved 1 value.', expect.anything()));
  });

  it('a failure on one value does not stop the rest: the dialog stays open with the failed value and its message', async () => {
    const spy = await renderPage({
      onReview: (valueId) => (valueId === 'v-total' ? fail(409, 'version_not_current', 'This version is no longer current.') : ok({}, 201)),
    });
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve 2 values' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Approved 1 of 2. Total: This version is no longer current.', expect.anything()),
    );
    expect(reviewPosts(spy).map((post) => post.path)).toEqual(['/values/v-total/review', '/values/v-due/review']);
    const stillOpen = screen.getByRole('dialog', { name: 'Approve pending values' });
    expect(within(stillOpen).getByRole('alert')).toHaveTextContent('Total: This version is no longer current.');
    expect(checkbox(stillOpen, /Total/)).toBeChecked();
    expect(within(stillOpen).queryByRole('checkbox', { name: /Due date/ })).not.toBeInTheDocument();
  });

  it('a rate limit stops the run: later values are not posted and stay in the list', async () => {
    const spy = await renderPage({ onReview: () => fail(429, 'rate_limited', ERROR_MESSAGES.rate_limited) });
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve 2 values' }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(`Approved 0 of 2. ${ERROR_MESSAGES.rate_limited}`, expect.anything()));
    expect(reviewPosts(spy)).toHaveLength(1);
    const stillOpen = screen.getByRole('dialog', { name: 'Approve pending values' });
    expect(checkbox(stillOpen, /Due date/)).toBeChecked();
  });
});

describe('Shift+A', () => {
  it('opens the bulk approve dialog', async () => {
    await renderPage();
    fireEvent.keyDown(window, { key: 'A', shiftKey: true });
    expect(await screen.findByRole('dialog', { name: 'Approve pending values' })).toBeInTheDocument();
  });

  it('does nothing while typing in an input', async () => {
    await renderPage();
    const input = document.createElement('input');
    document.body.append(input);
    fireEvent.keyDown(input, { key: 'A', shiftKey: true });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    input.remove();
  });
});
