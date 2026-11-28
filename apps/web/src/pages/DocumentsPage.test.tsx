import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetViewport, setTestViewportWidth } from '@/test/viewport';
import { fail, mockApi, ok, renderAt } from '@/test-utils';

vi.mock('sonner', () => ({ toast: { success: vi.fn<(m: string) => void>(), error: vi.fn<(m: string) => void>() } }));
import { toast } from 'sonner';

afterEach(() => {
  resetViewport();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const item = (over: Record<string, unknown>) => ({
  id: 'd1',
  type: 'invoice',
  title: 'acme.pdf',
  currentVersion: 2,
  status: 'extracted',
  needsReview: 3,
  hasWarnings: true,
  errorCode: null,
  errorMessage: null,
  updatedAt: '',
  ...over,
});

describe('DocumentsPage', () => {
  it('renders the documents table with status, version, review count and warning marker', async () => {
    mockApi(() => ok([item({}), item({ id: 'd2', title: 'lease.pdf', type: 'lease', hasWarnings: false, needsReview: 0 })]));
    renderAt('/');
    const row = (await screen.findByRole('link', { name: 'acme.pdf' })).closest('tr');
    expect(row).not.toBeNull();
    const cells = within(row as HTMLElement).getAllByRole('cell');
    expect(within(cells[1] as HTMLElement).getByText('Invoice')).toBeInTheDocument();
    expect(within(cells[2] as HTMLElement).getByText('Extracted')).toBeInTheDocument();
    expect(within(cells[3] as HTMLElement).getByText('v2')).toBeInTheDocument();
    expect(cells[4]).toHaveTextContent('3 need review');
    expect(within(cells[5] as HTMLElement).getByText('Has warnings')).toBeInTheDocument();
    const other = within(screen.getByRole('link', { name: 'lease.pdf' }).closest('tr') as HTMLElement);
    expect(other.queryByText('Has warnings')).not.toBeInTheDocument();
  });

  it('below md each document is one card link with status, version, type, review count and warnings', async () => {
    setTestViewportWidth(390);
    mockApi(() => ok([item({})]));
    renderAt('/');
    const link = await screen.findByRole('link', { name: /acme\.pdf/ });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const card = within(link);
    expect(card.getByText('Extracted')).toBeInTheDocument();
    expect(card.getByText('v2')).toBeInTheDocument();
    expect(card.getByText('Invoice')).toBeInTheDocument();
    expect(card.getByText('need review', { exact: false })).toHaveTextContent('3 need review');
    expect(card.getByText('Has warnings')).toBeInTheDocument();
    expect(link).toHaveAttribute('href', '/documents/d1');
  });

  it('shows the server message in a toast when the upload fails', async () => {
    const message = 'The uploaded file is not a PDF (it does not start with "%PDF-"). Upload a valid PDF file.';
    mockApi((url, init) => (init?.method === 'POST' ? fail(400, 'invalid_file', message) : ok([])));
    renderAt('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Upload document' }));
    const input = await screen.findByLabelText('PDF file');
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } });
    // Document type is chosen through the Select; drive it with the keyboard like a user.
    const trigger = screen.getByRole('combobox', { name: 'Document type' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: 'Invoice' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Upload document' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
  });

  it("shows a failed document's own error message, not the generic text for its code", async () => {
    const msg = 'The PDF is password-protected. Remove the password and upload it again.';
    mockApi(() => ok([item({ status: 'failed', errorCode: 'parse_failed', errorMessage: msg, needsReview: 0 })]));
    renderAt('/');
    const row = (await screen.findByRole('link', { name: 'acme.pdf' })).closest('tr') as HTMLElement;
    expect(within(row).getAllByText(msg).length).toBeGreaterThan(0);
    expect(within(row).queryByText(/instead of a scan/)).not.toBeInTheDocument();
  });

  it('clamps a long title to two lines with the full title in a tooltip, never nowrap', async () => {
    const longTitle = 'Master services agreement between the parties '.repeat(8).trim();
    mockApi(() => ok([item({ title: longTitle })]));
    renderAt('/');
    const link = await screen.findByRole('link', { name: longTitle });
    const titleText = link.querySelector('span');
    expect(titleText?.className).toContain('line-clamp-2');
    const titleCell = link.closest('td') as HTMLElement;
    expect(titleCell.className).not.toContain('nowrap');
    expect(link.className).not.toContain('nowrap');
    fireEvent.focus(link);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(longTitle);
  });

  it('on a phone, keyboard focus on a card shows the full title in a tooltip', async () => {
    setTestViewportWidth(390);
    const longTitle = 'Master services agreement between the parties '.repeat(8).trim();
    mockApi(() => ok([item({ title: longTitle })]));
    renderAt('/');
    const link = await screen.findByRole('link', { name: new RegExp(longTitle.slice(0, 30)) });
    fireEvent.focus(link);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(longTitle);
  });

  it('opens the document when a table row is clicked outside the title link', async () => {
    mockApi((url) => (url.pathname === '/documents' ? ok([item({})]) : fail(404, 'document_not_found', 'x')));
    renderAt('/');
    const row = (await screen.findByRole('link', { name: 'acme.pdf' })).closest('tr') as HTMLElement;
    fireEvent.click(within(row).getByText('Invoice'));
    await waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument());
  });

  it('shows an empty state with an upload button when there are no documents', async () => {
    mockApi(() => ok([]));
    renderAt('/');
    expect(await screen.findByText('No documents yet')).toBeInTheDocument();
    expect(screen.getByText('Upload a PDF to get started.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Upload document' })).toHaveLength(2);
  });

  it('shows an empty state with a link to all documents when a filter matches nothing', async () => {
    mockApi(() => ok([item({ needsReview: 0 })]));
    renderAt('/?filter=review');
    expect(await screen.findByText('Nothing needs review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show all documents' })).toHaveAttribute('href', '/');
  });

  it('shows skeleton rows while loading and no spinner', async () => {
    mockApi(() => new Promise<Response>(() => {}));
    renderAt('/');
    const loading = await screen.findByLabelText('Loading documents');
    expect(loading.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(5);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(document.querySelector('.animate-spin')).toBeNull();
  });

  it('shows skeleton cards while loading below md', async () => {
    setTestViewportWidth(390);
    mockApi(() => new Promise<Response>(() => {}));
    renderAt('/');
    const loading = await screen.findByLabelText('Loading documents');
    expect(loading.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(4);
  });

  it('shows the per-code error message and Try again fetches the list again', async () => {
    let calls = 0;
    const spy = mockApi(() => {
      calls += 1;
      return calls === 1 ? fail(503, 'database_unavailable', 'x') : ok([item({})]);
    });
    renderAt('/');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/try again/i);
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'acme.pdf' })).toBeInTheDocument();
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('opens the upload form from the header, posts the same request and toasts success', async () => {
    const spy = mockApi((url, init) => (init?.method === 'POST' ? ok({}, 202) : ok([])));
    renderAt('/');
    fireEvent.click(await screen.findByRole('button', { name: 'Upload document' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('PDF file'), {
      target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.keyDown(within(dialog).getByRole('combobox', { name: 'Document type' }), { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: 'Invoice' }));
    fireEvent.change(within(dialog).getByLabelText('Title (optional)'), { target: { value: ' My invoice ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Upload document' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Document uploaded and queued for extraction.'));
    const post = spy.mock.calls.find(([, init]) => init?.method === 'POST');
    const body = post?.[1]?.body as FormData;
    expect(new URL(String(post?.[0])).pathname).toBe('/documents');
    expect(body.get('type')).toBe('invoice');
    expect(body.get('title')).toBe('My invoice');
    expect((body.get('file') as File).name).toBe('a.pdf');
  });
});
