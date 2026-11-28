import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeDetail, mockApi, ok, renderAt } from '@/test-utils';

afterEach(() => vi.unstubAllGlobals());

describe('app shell', () => {
  it('renders the header and documents page at /', async () => {
    mockApi(() => ok([]));
    renderAt('/');
    expect(screen.getByText('Extraction review')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Documents' })).toBeInTheDocument();
    expect(await screen.findByText(/No documents yet/)).toBeInTheDocument();
  });

  it('requests :id and ?version= on the detail route', async () => {
    const spy = mockApi(() => ok(makeDetail({ id: 'abc', title: 'abc.pdf' })));
    renderAt('/documents/abc?version=3');
    expect(await screen.findByRole('heading', { name: 'abc.pdf' })).toBeInTheDocument();
    expect(String(spy.mock.calls[0]?.[0])).toContain('/documents/abc?version=3');
  });

  it('renders not-found for unknown routes', () => {
    renderAt('/nope');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
