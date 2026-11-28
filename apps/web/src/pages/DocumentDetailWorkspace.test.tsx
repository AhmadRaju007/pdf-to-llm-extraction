import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setShortcutsDialogOpen } from '@/hooks/use-shortcuts-dialog';
import { setTestViewportWidth } from '@/test/viewport';
import { fail, makeDetail, makeValue, mockApi, ok, renderAt } from '@/test-utils';

vi.mock('sonner', () => ({ toast: { success: vi.fn<(m: string) => void>(), error: vi.fn<(m: string) => void>() } }));
import { toast } from 'sonner';

afterEach(() => {
  setShortcutsDialogOpen(false);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const TEXT = 'Invoice INV-9 total 100.00 due 2025-01-05';

function detail() {
  return makeDetail({
    version: { ...makeDetail().version, parsedText: TEXT },
    values: [
      makeValue({ id: 'v-total', field: 'total', label: 'Total', value: '100.00', evidence: '100.00', evidenceStart: 20, evidenceEnd: 26 }),
      makeValue({ id: 'v-due', field: 'due', label: 'Due date', value: '2025-01-05', evidence: '2025-01-05', evidenceStart: 31, evidenceEnd: 41 }),
      makeValue({ id: 'v-vendor', field: 'vendor', label: 'Vendor', value: 'Acme', evidence: 'Acme', state: 'approved' }),
    ],
  });
}

function serve() {
  return mockApi((url, init) => {
    if (init?.method === 'POST') return ok({}, 201);
    if (url.searchParams.get('version') === '1') return ok({ ...detail(), isCurrent: false });
    return ok(detail());
  });
}

function postCalls(spy: ReturnType<typeof serve>) {
  return spy.mock.calls.filter((call) => call[1]?.method === 'POST');
}

function press(key: string, target: Element | Window = window) {
  fireEvent.keyDown(target, { key });
}

async function renderPage(path = '/documents/doc-1') {
  const spy = serve();
  renderAt(path);
  await screen.findByRole('list', { name: 'Values' });
  return spy;
}

function selectedLabel(): string | null {
  return document.querySelector('li[aria-current="true"]')?.getAttribute('aria-label') ?? null;
}

describe('detail page below lg', () => {
  it('shows the quote in the Document tab when a value is tapped, and Back to values keeps the row selected', async () => {
    setTestViewportWidth(390);
    await renderPage();
    fireEvent.click(screen.getByRole('listitem', { name: 'Due date' }));
    expect(await screen.findByLabelText('Parsed document text')).toBeInTheDocument();
    expect(document.querySelector('mark')?.textContent).toBe('2025-01-05');

    fireEvent.click(screen.getByRole('button', { name: 'Back to values' }));
    expect(await screen.findByRole('list', { name: 'Values' })).toBeInTheDocument();
    expect(selectedLabel()).toBe('Due date');
  });

  it('the focusable tab panel shows a focus ring', async () => {
    setTestViewportWidth(390);
    await renderPage();
    expect(screen.getByRole('tabpanel')).toHaveClass('focus-visible:outline-2', 'focus-visible:outline-solid');
  });
});

describe('row actions', () => {
  it('Approve posts the approved decision and toasts', async () => {
    const spy = await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Approve Total' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Saved review for Total.', expect.anything()));
    const [post] = postCalls(spy);
    expect(String(post?.[0])).toMatch(/\/values\/v-total\/review$/);
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ decision: 'approved' });
  });

  it('Correct opens the review dialog with focus in Corrected value', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Correct Total' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Review Total')).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByLabelText('Corrected value')).toHaveFocus());
  });

  it('closing the review dialog with Escape returns focus to the Correct button that opened it', async () => {
    await renderPage();
    const trigger = screen.getByRole('button', { name: 'Correct Total' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(within(dialog).getByLabelText('Corrected value'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('closing a review dialog opened with c returns focus to the selected row', async () => {
    await renderPage();
    press('j');
    press('c');
    const dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(within(dialog).getByLabelText('Corrected value'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('listitem', { name: 'Total' })).toHaveFocus());
  });

  it('an older version has no approve or correct buttons', async () => {
    await renderPage('/documents/doc-1?version=1');
    expect(screen.queryByRole('button', { name: /^(Approve|Correct) / })).not.toBeInTheDocument();
  });
});

describe('keyboard shortcuts', () => {
  it('j and k move the selection through needs-review values first, wrapping at both ends', async () => {
    await renderPage();
    press('j');
    expect(selectedLabel()).toBe('Total');
    press('j');
    expect(selectedLabel()).toBe('Due date');
    press('j');
    expect(selectedLabel()).toBe('Vendor');
    press('j');
    expect(selectedLabel()).toBe('Total');
    press('k');
    expect(selectedLabel()).toBe('Vendor');
  });

  it('a approves the selected value and selects the next one that needs review', async () => {
    const spy = await renderPage();
    press('j');
    press('a');
    await waitFor(() => expect(selectedLabel()).toBe('Due date'));
    const [post] = postCalls(spy);
    expect(String(post?.[0])).toMatch(/\/values\/v-total\/review$/);
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ decision: 'approved' });
  });

  it('c opens the review dialog for the selected value', async () => {
    await renderPage();
    press('j');
    press('c');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Review Total')).toBeInTheDocument();
  });

  it('? opens the Keyboard shortcuts dialog, and so does the top bar button', async () => {
    await renderPage();
    press('?');
    expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Keyboard shortcuts' }));
    expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();
  });

  it('nothing fires while typing in an input', async () => {
    const spy = await renderPage();
    const input = document.createElement('input');
    document.body.append(input);
    press('j', input);
    press('a', input);
    press('c', input);
    expect(selectedLabel()).toBeNull();
    expect(postCalls(spy)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    input.remove();
  });

  it('nothing fires while a dialog is open', async () => {
    await renderPage();
    press('j');
    press('c');
    await screen.findByRole('dialog');
    press('j');
    expect(selectedLabel()).toBe('Total');
  });

  it('nothing fires on a read-only older version', async () => {
    const spy = await renderPage('/documents/doc-1?version=1');
    press('j');
    press('a');
    press('?');
    expect(selectedLabel()).toBeNull();
    expect(postCalls(spy)).toHaveLength(0);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('loading and error states', () => {
  it('shows the detail skeleton while the document loads', () => {
    mockApi(() => new Promise<Response>(() => undefined));
    renderAt('/documents/doc-1');
    expect(screen.getByLabelText('Loading document')).toHaveAttribute('aria-busy', 'true');
  });

  it('shows the server message and a Try again button when the load fails', async () => {
    mockApi(() => fail(503, 'database_unavailable', 'The database is not reachable. Try again in a moment.'));
    renderAt('/documents/doc-1');
    expect(await screen.findByText('The database is not reachable. Try again in a moment.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
  describe('a refetch that fails after the page loaded', () => {
    const OUTAGE = 'The database is not reachable. Try again in a moment.';

    function serveThenFail() {
      let failing = false;
      mockApi(() => (failing ? fail(503, 'database_unavailable', OUTAGE) : ok(detail())));
      return () => {
        failing = true;
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      };
    }

    it('a refetch that fails after the page loaded keeps the values on screen and shows the error above them', async () => {
      const breakApi = serveThenFail();
      renderAt('/documents/doc-1');
      await screen.findByRole('button', { name: 'Approve Total' });
      breakApi();
      expect(await screen.findByText(OUTAGE)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Approve Total' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('text typed in an open review dialog survives a failed refetch', async () => {
      const breakApi = serveThenFail();
      renderAt('/documents/doc-1');
      fireEvent.click(await screen.findByRole('button', { name: 'Correct Total' }));
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByLabelText('Corrected value'), { target: { value: '101.00' } });
      breakApi();
      expect(await screen.findByText(OUTAGE)).toBeInTheDocument();
      expect(within(screen.getByRole('dialog')).getByLabelText('Corrected value')).toHaveValue('101.00');
    });
  });
});
