import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { DocumentListItem } from '@lomi/core';
import { describe, expect, it } from 'vitest';
import { setTestViewportWidth } from '@/test/viewport';
import { makeDetail, mockApi, ok, renderAt } from '@/test-utils';

function makeItem(over: Partial<DocumentListItem>): DocumentListItem {
  return {
    id: 'd1',
    type: 'invoice',
    title: 'acme.pdf',
    currentVersion: 1,
    status: 'extracted',
    needsReview: 0,
    hasWarnings: false,
    errorCode: null,
    errorMessage: null,
    updatedAt: '',
    ...over,
  };
}

const LIST = [
  makeItem({ id: 'a', title: 'a.pdf', needsReview: 3 }),
  makeItem({ id: 'b', title: 'b.pdf', needsReview: 1 }),
  makeItem({ id: 'c', title: 'c.pdf', status: 'queued' }),
  makeItem({ id: 'd', title: 'd.pdf', status: 'failed', errorCode: 'x' }),
];

function documentRoutes(url: URL) {
  if (url.pathname === '/documents') return ok(LIST);
  return ok(makeDetail({ title: 'acme-lease.pdf' }));
}

describe('AppLayout', () => {
  it('shows the four views in the rail with counts from the documents list', async () => {
    mockApi(documentRoutes);
    renderAt('/');
    const nav = screen.getByRole('navigation', { name: 'Document views' });

    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('aria-label'))).toEqual([
      'All documents',
      'Needs review',
      'In progress',
      'Failed',
    ]);
    expect(await within(nav).findByLabelText('2 Needs review')).toBeInTheDocument();
    expect(within(nav).getByLabelText('1 In progress')).toBeInTheDocument();
    expect(within(nav).getByLabelText('1 Failed')).toBeInTheDocument();
    expect(within(nav).getByLabelText('4 All documents')).toBeInTheDocument();
  });

  it('marks the current view with aria-current and filters the list to it', async () => {
    mockApi(documentRoutes);
    renderAt('/?filter=failed');
    const nav = screen.getByRole('navigation', { name: 'Document views' });

    expect(within(nav).getByRole('link', { name: /Failed/ })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: /All documents/ })).not.toHaveAttribute('aria-current');
    expect(await screen.findByRole('link', { name: 'd.pdf' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'a.pdf' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^Failed/ })).toBeInTheDocument();
  });

  it('offers a way back to all documents when a view has no match', async () => {
    mockApi((url) => (url.pathname === '/documents' ? ok([makeItem({})]) : ok(makeDetail())));
    renderAt('/?filter=failed');

    expect(await screen.findByText('No failed documents')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show all documents' })).toHaveAttribute('href', '/');
  });

  it('replaces the rail with a menu button that opens the same items in a sheet below lg', async () => {
    setTestViewportWidth(390);
    mockApi(documentRoutes);
    renderAt('/');

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    const dialog = await screen.findByRole('dialog');
    const nav = within(dialog).getByRole('navigation', { name: 'Document views' });

    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
      expect.stringContaining('All documents'),
      expect.stringContaining('Needs review'),
      expect.stringContaining('In progress'),
      expect.stringContaining('Failed'),
    ]);
    expect(await within(nav).findByLabelText('2 Needs review')).toBeInTheDocument();
  });

  it('shows the document title in the breadcrumb on a detail route and makes no extra list request', async () => {
    const fetchSpy = mockApi(documentRoutes);
    renderAt('/documents/doc-1');

    const header = screen.getByRole('banner');
    await waitFor(() => expect(within(header).getByText('acme-lease.pdf')).toBeInTheDocument());
    expect(within(header).getByRole('link', { name: 'Documents' })).toHaveAttribute('href', '/');

    const requestedPaths = fetchSpy.mock.calls.map(([input]) => new URL(String(input)).pathname);
    expect(requestedPaths).not.toContain('/documents');
  });

  it('names the home link in the top bar even when its text is hidden on a phone', async () => {
    setTestViewportWidth(390);
    mockApi(documentRoutes);
    renderAt('/');
    expect(await screen.findByRole('link', { name: 'Extraction review' })).toHaveAttribute('href', '/');
  });
});
