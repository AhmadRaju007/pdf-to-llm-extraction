import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, ok, renderAt } from '@/test-utils';

describe('NotFoundPage', () => {
  it('shows "Page not found" with a link back to the documents list', async () => {
    mockApi(() => ok([]));
    renderAt('/nowhere');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to documents' })).toHaveAttribute('href', '/');
  });
});
