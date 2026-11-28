// Keep the ids in sync with THEME_IDS in the inline script in index.html (tokens.test.ts checks this).
export const THEMES = [{ id: 'workspace', label: 'Workspace' }] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

export const DEFAULT_THEME: ThemeId = 'workspace';

export const MODE_STORAGE_KEY = 'lomi-ui-mode';
export const THEME_STORAGE_KEY = 'lomi-ui-theme';

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}
