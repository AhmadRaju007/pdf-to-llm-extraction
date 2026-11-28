import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { formatHex, parse, wcagContrast } from 'culori';
import type { Color } from 'culori';
import { describe, expect, it } from 'vitest';
import { THEMES } from './themes';

const webRoot = path.resolve(import.meta.dirname, '../..');
const themesDirectory = path.join(webRoot, 'src/themes');

type Mode = 'light' | 'dark';
const MODES: Mode[] = ['light', 'dark'];

const STATUS_NAMES = [
  'queued',
  'extracting',
  'extracted',
  'failed',
  'superseded',
  'pending',
  'approved',
  'corrected',
  'carried-over',
  'gap',
];

const REQUIRED_TOKENS = [
  ...[
    'background foreground card card-foreground popover popover-foreground primary primary-foreground',
    'secondary secondary-foreground muted muted-foreground accent accent-foreground destructive',
    'destructive-foreground border input ring chart-1 chart-2 chart-3 chart-4 chart-5 radius',
    'sidebar sidebar-foreground sidebar-primary sidebar-primary-foreground sidebar-accent',
    'sidebar-accent-foreground sidebar-border sidebar-ring',
    'success success-foreground warning warning-foreground info info-foreground',
    'highlight highlight-foreground',
  ].flatMap((line) => line.split(' ')),
  ...STATUS_NAMES.flatMap((name) => [
    `status-${name}`,
    `status-${name}-foreground`,
    `status-${name}-border`,
  ]),
];

// [foreground, background] pairs that need 4.5:1.
const TEXT_PAIRS: [string, string][] = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'card'],
  ['accent-foreground', 'accent'],
  ['destructive-foreground', 'destructive'],
  ['destructive', 'background'],
  ['primary', 'background'],
  ['success-foreground', 'success'],
  ['warning-foreground', 'warning'],
  ['info-foreground', 'info'],
  ['highlight-foreground', 'highlight'],
  ['sidebar-foreground', 'sidebar'],
  ['sidebar-primary-foreground', 'sidebar-primary'],
  ['sidebar-accent-foreground', 'sidebar-accent'],
  ...STATUS_NAMES.flatMap((name): [string, string][] => [
    [`status-${name}-foreground`, `status-${name}`],
    [`status-${name}-foreground`, 'background'],
  ]),
];

// Pairs that need 3:1 (control borders and focus rings).
const NON_TEXT_PAIRS: [string, string][] = [
  ['ring', 'background'],
  ['input', 'background'],
  ['sidebar-ring', 'sidebar'],
  ['sidebar-primary', 'sidebar'],
];

type TokenBlock = Record<string, string>;

function parseBlock(css: string, selector: string): TokenBlock | undefined {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return undefined;
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const tokens: TokenBlock = {};
  for (const match of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    const [, name = '', value = ''] = match;
    tokens[name] = value.trim();
  }
  return tokens;
}

function readThemeFiles() {
  return readdirSync(themesDirectory)
    .filter((fileName) => fileName.endsWith('.css'))
    .map((fileName) => {
      const themeId = fileName.replace(/\.css$/, '');
      const css = readFileSync(path.join(themesDirectory, fileName), 'utf8');
      const blocks: Record<Mode, TokenBlock | undefined> = {
        light: parseBlock(css, `[data-theme="${themeId}"]`),
        dark: parseBlock(css, `[data-theme="${themeId}"].dark`),
      };
      return { themeId, blocks };
    });
}

function toOpaque(value: string, backdrop: Color | undefined): Color {
  const parsed = parse(value);
  if (!parsed) throw new Error(`Cannot parse colour "${value}"`);
  const alpha = parsed.alpha ?? 1;
  if (alpha >= 1 || !backdrop) return parsed;
  const rgbParsed = parse(formatHex(parsed));
  const rgbBackdrop = parse(formatHex(backdrop));
  if (!rgbParsed || !rgbBackdrop || rgbParsed.mode !== 'rgb' || rgbBackdrop.mode !== 'rgb') {
    throw new Error(`Cannot composite "${value}"`);
  }
  return {
    mode: 'rgb',
    r: rgbParsed.r * alpha + rgbBackdrop.r * (1 - alpha),
    g: rgbParsed.g * alpha + rgbBackdrop.g * (1 - alpha),
    b: rgbParsed.b * alpha + rgbBackdrop.b * (1 - alpha),
  };
}

function tokenValue(block: TokenBlock, token: string): string {
  const value = block[token];
  if (value === undefined) throw new Error(`Token --${token} is missing`);
  return value;
}

function measureContrast(block: TokenBlock, foregroundToken: string, backgroundToken: string) {
  const pageBackground = toOpaque(tokenValue(block, 'background'), undefined);
  const background = toOpaque(tokenValue(block, backgroundToken), pageBackground);
  const foreground = toOpaque(tokenValue(block, foregroundToken), background);
  return wcagContrast(foreground, background);
}

function findContrastFailures(minimumRatio: number, pairs: [string, string][]) {
  const failures: string[] = [];
  for (const { themeId, blocks } of readThemeFiles()) {
    for (const mode of MODES) {
      const block = blocks[mode];
      if (!block) continue;
      for (const [foregroundToken, backgroundToken] of pairs) {
        const ratio = measureContrast(block, foregroundToken, backgroundToken);
        if (ratio < minimumRatio) {
          failures.push(
            `theme=${themeId} mode=${mode} pair=${foregroundToken} on ${backgroundToken} ratio=${ratio.toFixed(2)} (needs ${minimumRatio})`,
          );
        }
      }
    }
  }
  return failures;
}

describe('theme files', () => {
  it('define both blocks and every required token', () => {
    const problems: string[] = [];
    for (const { themeId, blocks } of readThemeFiles()) {
      for (const mode of MODES) {
        const block = blocks[mode];
        if (!block) {
          problems.push(`theme=${themeId} mode=${mode} block is missing`);
          continue;
        }
        for (const token of REQUIRED_TOKENS) {
          if (!(token in block)) problems.push(`theme=${themeId} mode=${mode} token --${token} is missing`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('match the theme ids in themes.ts and in the index.html inline script', () => {
    const fileIds = readThemeFiles().map((theme) => theme.themeId).toSorted();
    const codeIds = THEMES.map((theme) => theme.id).toSorted();
    const html = readFileSync(path.join(webRoot, 'index.html'), 'utf8');
    const listMatch = /THEME_IDS\s*=\s*\[([^\]]*)\]/.exec(html);
    const htmlIds = [...(listMatch?.[1] ?? '').matchAll(/'([^']+)'/g)].map((match) => match[1] ?? '').toSorted();

    expect(codeIds).toEqual(fileIds);
    expect(htmlIds).toEqual(codeIds);
  });
});

describe('theme contrast', () => {
  it('keeps text pairs at 4.5:1 or more', () => {
    expect(findContrastFailures(4.5, TEXT_PAIRS)).toEqual([]);
  });

  it('keeps control borders and focus rings at 3:1 or more', () => {
    expect(findContrastFailures(3, NON_TEXT_PAIRS)).toEqual([]);
  });
});
