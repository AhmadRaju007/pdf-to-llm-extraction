import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { setTestViewportWidth } from '@/test/viewport';
import { ResponsiveDialog, ResponsiveDialogFooter } from './ResponsiveDialog';

function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <ResponsiveDialog open={open} onOpenChange={setOpen} title="Review value" description="Check the quote.">
      <p>Body text</p>
      <ResponsiveDialogFooter>
        <button type="button">Save</button>
      </ResponsiveDialogFooter>
    </ResponsiveDialog>
  );
}

describe('ResponsiveDialog', () => {
  it('renders a centred dialog at desktop width with its title, content and footer', () => {
    render(<Harness />);
    const dialog = screen.getByRole('dialog', { name: 'Review value' });

    expect(dialog).toHaveAttribute('data-slot', 'dialog-content');
    expect(dialog).toHaveClass('top-1/2', 'left-1/2');
    expect(screen.getByText('Body text')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('renders a bottom sheet with the same title and content at phone width', () => {
    setTestViewportWidth(390);
    render(<Harness />);
    const sheet = screen.getByRole('dialog', { name: 'Review value' });

    expect(sheet).toHaveAttribute('data-side', 'bottom');
    expect(sheet).toHaveClass('max-h-[90dvh]', 'rounded-t-xl');
    expect(screen.getByText('Check the quote.')).toBeInTheDocument();
    expect(screen.getByText('Body text')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('closes from the close button in both layouts', () => {
    const { unmount } = render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    unmount();

    setTestViewportWidth(390);
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
