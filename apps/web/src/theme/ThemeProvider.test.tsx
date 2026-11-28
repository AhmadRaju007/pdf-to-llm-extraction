import { act, render } from '@testing-library/react';
import { useTheme } from 'next-themes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setPrefersDark } from '@/test/viewport';
import { ThemeProvider, useAppTheme } from './ThemeProvider';

let latestMode: ReturnType<typeof useTheme>;
let latestAppTheme: ReturnType<typeof useAppTheme>;

function Probe() {
  latestMode = useTheme();
  latestAppTheme = useAppTheme();
  return null;
}

function renderProvider() {
  return render(
    <ThemeProvider>
      <Probe />
    </ThemeProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.className = '';
  delete document.documentElement.dataset.theme;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ThemeProvider', () => {
  it('adds the dark class and stores the mode', () => {
    renderProvider();
    act(() => latestMode.setTheme('dark'));

    expect(document.documentElement).toHaveClass('dark');
    expect(window.localStorage.getItem('lomi-ui-mode')).toBe('dark');
  });

  it('follows the system preference in system mode', () => {
    renderProvider();
    act(() => latestMode.setTheme('system'));
    expect(document.documentElement).not.toHaveClass('dark');

    act(() => setPrefersDark(true));
    expect(document.documentElement).toHaveClass('dark');
  });

  it('applies and stores the theme name', () => {
    renderProvider();
    expect(document.documentElement.dataset.theme).toBe('workspace');

    act(() => latestAppTheme.setTheme('workspace'));
    expect(document.documentElement.dataset.theme).toBe('workspace');
    expect(window.localStorage.getItem('lomi-ui-theme')).toBe('workspace');
  });

  it('falls back to workspace for an unknown stored theme', () => {
    window.localStorage.setItem('lomi-ui-theme', 'does-not-exist');
    renderProvider();

    expect(latestAppTheme.theme).toBe('workspace');
    expect(document.documentElement.dataset.theme).toBe('workspace');
  });

  it('falls back to workspace when the stored theme is one that was removed', () => {
    window.localStorage.setItem('lomi-ui-theme', 'neutral');
    renderProvider();

    expect(latestAppTheme.theme).toBe('workspace');
    expect(document.documentElement.dataset.theme).toBe('workspace');
  });

  it('does not crash when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(() => renderProvider()).not.toThrow();
    expect(() => act(() => latestAppTheme.setTheme('workspace'))).not.toThrow();
    expect(latestAppTheme.theme).toBe('workspace');
  });
});
