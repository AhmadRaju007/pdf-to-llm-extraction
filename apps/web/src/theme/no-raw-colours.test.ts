import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = join(__dirname, '..');

const PALETTE_NAMES =
  'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone';
const COLOUR_UTILITIES =
  'bg|text|border|ring|outline|fill|stroke|from|via|to|decoration|divide|shadow|accent|caret|placeholder';

interface Rule {
  name: string;
  pattern: RegExp;
  /** Which files the rule applies to. */
  applies: (file: string) => boolean;
}

const isCode = (file: string) => /\.tsx?$/.test(file);
const isTheme = (file: string) => file.startsWith('themes/') && file.endsWith('.css');

const RULES: Rule[] = [
  { name: 'hex colour', pattern: /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/, applies: (file) => !isTheme(file) },
  { name: 'colour function', pattern: /\b(?:oklch|rgba?|hsl)\(/, applies: isCode },
  {
    name: 'palette colour class',
    pattern: new RegExp(`\\b(?:${COLOUR_UTILITIES})-(?:${PALETTE_NAMES})-\\d{2,3}\\b`),
    applies: isCode,
  },
  {
    name: 'black or white colour class',
    pattern: new RegExp(`\\b(?:${COLOUR_UTILITIES})-(?:black|white)\\b`),
    applies: isCode,
  },
  { name: 'arbitrary font size', pattern: /\btext-\[\d/, applies: isCode },
  { name: 'arbitrary colour', pattern: /\b(?:bg|text|border|ring|fill|stroke)-\[(?:#|rgb|hsl|oklch|color|var)/, applies: isCode },
];

interface AllowedUse {
  file: string;
  pattern: RegExp;
  reason: string;
}

/** Stock shadcn classes in ui/* that have no token equivalent. Keep this list short. */
const ALLOWLIST: AllowedUse[] = [
  { file: 'components/ui/dialog.tsx', pattern: /bg-black\/10/, reason: 'stock shadcn dialog overlay scrim' },
  { file: 'components/ui/sheet.tsx', pattern: /bg-black\/10/, reason: 'stock shadcn sheet overlay scrim' },
  { file: 'components/ui/button.tsx', pattern: /text-\[0\.8rem\]/, reason: 'stock shadcn small button size' },
  {
    file: 'components/ui/button.tsx',
    pattern: /bg-\[color-mix\(in_oklch,var\(--secondary\)/,
    reason: 'stock shadcn secondary hover mix, built from tokens',
  },
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    const isSource = /\.(ts|tsx|css)$/.test(entry.name) && !/\.test\./.test(entry.name);
    return isSource ? [path] : [];
  });
}

function isAllowed(file: string, line: string): boolean {
  return ALLOWLIST.some((allowed) => allowed.file === file && allowed.pattern.test(line));
}

function findViolations(): string[] {
  const violations: string[] = [];
  for (const path of sourceFiles(SRC_DIR)) {
    const file = relative(SRC_DIR, path).split('\\').join('/');
    const lines = readFileSync(path, 'utf8').split('\n');
    lines.forEach((line, index) => {
      for (const rule of RULES) {
        if (!rule.applies(file) || !rule.pattern.test(line) || isAllowed(file, line)) continue;
        violations.push(`${file}:${index + 1} ${rule.name}: ${line.trim().slice(0, 100)}`);
      }
    });
  }
  return violations;
}

describe('no raw colours outside the theme files', () => {
  it('finds no hard-coded colours, palette classes or arbitrary sizes', () => {
    expect(findViolations()).toEqual([]);
  });
});
