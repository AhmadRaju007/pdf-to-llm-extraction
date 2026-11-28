import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, mockApi } from '@/test-utils';
import { UploadVersionForm } from './UploadVersionForm';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn<(message: string) => void>(),
    error: vi.fn<(message: string) => void>(),
    info: vi.fn<(message: string) => void>(),
  },
}));
import { toast } from 'sonner';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function uploadWith(httpStatus: number, accepted: { version: number; status: string }) {
  mockApi(() =>
    json({ success: true, data: { documentId: 'doc-1', versionId: 'ver-1', ...accepted } }, httpStatus),
  );
  const onUploaded = vi.fn<() => void>();
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <UploadVersionForm documentId="doc-1" onUploaded={onUploaded} />
    </QueryClientProvider>,
  );
  const file = new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('New version (PDF)'), { target: { files: [file] } });
  fireEvent.click(screen.getByRole('button', { name: 'Upload new version' }));
  await waitFor(() => expect(onUploaded).toHaveBeenCalled());
}

describe('UploadVersionForm', () => {
  it('a new version (HTTP 202) is reported as uploaded and queued', async () => {
    await uploadWith(202, { version: 3, status: 'queued' });
    expect(toast.success).toHaveBeenCalledWith('Version 3 uploaded and queued for extraction.', expect.anything());
    expect(toast.info).not.toHaveBeenCalled();
  });

  it('an identical file is reported as identical, not as queued', async () => {
    await uploadWith(200, { version: 2, status: 'queued' });
    expect(toast.info).toHaveBeenCalledWith(
      'This file is identical to version 2. Nothing was uploaded.',
      expect.anything(),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('an identical file on a failed version points the person to Retry', async () => {
    await uploadWith(200, { version: 2, status: 'failed' });
    expect(toast.info).toHaveBeenCalledWith(
      'This file is identical to version 2. Nothing was uploaded. Use Retry extraction to try it again.',
      expect.anything(),
    );
  });
});
