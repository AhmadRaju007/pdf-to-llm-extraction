import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '@/components/StatusBadge';

describe('StatusBadge', () => {
  const cases: Array<[string, string]> = [
    ['queued', 'Queued'],
    ['extracting', 'Extracting'],
    ['extracted', 'Extracted'],
    ['failed', 'Failed'],
    ['superseded', 'Superseded'],
  ];

  it.each(cases)('shows %s as "%s" with its own variant', (status, label) => {
    render(<StatusBadge status={status} />);
    expect(screen.getByText(label)).toHaveAttribute('data-variant', status);
  });

  it('falls back to the outline variant for an unknown status', () => {
    render(<StatusBadge status="mystery" />);
    expect(screen.getByText('Mystery')).toHaveAttribute('data-variant', 'outline');
  });
});
