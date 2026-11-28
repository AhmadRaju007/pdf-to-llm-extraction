import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { ThemeMenu } from './ThemeMenu';

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.className = '';
});

describe('ThemeMenu', () => {
  it('switches to dark mode', async () => {
    render(
      <ThemeProvider>
        <ThemeMenu />
      </ThemeProvider>,
    );

    const trigger = screen.getByRole('button', { name: 'Theme and colour mode' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitemradio', { name: /dark/i }));

    expect(document.documentElement).toHaveClass('dark');
  });
});
