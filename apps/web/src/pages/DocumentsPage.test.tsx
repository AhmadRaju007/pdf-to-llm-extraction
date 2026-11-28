import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fail, mockApi, ok, renderAt } from '@/test-utils';

vi.mock('sonner', () => ({ toast: { success: vi.fn<(m: string) => void>(), error: vi.fn<(m: string) => void>() } }));
import { toast } from 'sonner';

afterEach(() => {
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
  updatedAt: '',
  ...over,
});

describe('DocumentsPage', () => {
  it('renders the documents table with status, version, review count and warning marker', async () => {
    mockApi(() => ok([item({}), item({ id: 'd2', title: 'lease.pdf', type: 'lease', hasWarnings: false, needsReview: 0 })]));
    renderAt('/');
    const row = (await screen.findByRole('link', { name: 'acme.pdf' })).closest('tr');
    expect(row).not.toBeNull();
    const r = within(row as HTMLElement);
    expect(r.getByText('Invoice')).toBeInTheDocument();
    expect(r.getByText('Extracted')).toBeInTheDocument();
    expect(r.getByText('v2')).toBeInTheDocument();
    expect(r.getByText('3 need review')).toBeInTheDocument();
    expect(r.getByText('Has warnings')).toBeInTheDocument();
    const other = within(screen.getByRole('link', { name: 'lease.pdf' }).closest('tr') as HTMLElement);
    expect(other.queryByText('Has warnings')).not.toBeInTheDocument();
  });

  it('shows the server message in a toast when the upload fails', async () => {
    const message = 'The uploaded file is not a PDF (it does not start with "%PDF-"). Upload a valid PDF file.';
    mockApi((url, init) => (init?.method === 'POST' ? fail(400, 'invalid_file', message) : ok([])));
    renderAt('/');
    const input = await screen.findByLabelText('PDF file');
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] } });
    // Document type is chosen through the Select; drive it with the keyboard like a user.
    const trigger = screen.getByRole('combobox', { name: 'Document type' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: 'Invoice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Upload document' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
  });
});
