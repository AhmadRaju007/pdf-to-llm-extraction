import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = join(__dirname, '..');
const WORKSPACE_RADIUS_PX = 6;

/** The only places where a fully round shape is meant (true circles and scrollbar thumbs). */
const ROUND_ALLOWLIST = ['components/ui/scroll-area.tsx'];

function readIndexCss(): string {
  return readFileSync(join(SRC_DIR, 'index.css'), 'utf8');
}

function resolveRadiusPx(token: string): number {
  const match = new RegExp(`--radius-${token}:\\s*([^;]+);`).exec(readIndexCss());
  if (!match?.[1]) throw new Error(`--radius-${token} is not defined in index.css`);
  const expression = match[1].trim();
  if (expression === 'var(--radius)') return WORKSPACE_RADIUS_PX;
  const offset = /^calc\(var\(--radius\)\s*([+-])\s*(\d+)px\)$/.exec(expression);
  if (!offset?.[1] || !offset[2]) throw new Error(`Unsupported radius expression "${expression}"`);
  const amount = Number(offset[2]);
  return offset[1] === '+' ? WORKSPACE_RADIUS_PX + amount : WORKSPACE_RADIUS_PX - amount;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

describe('radius scale', () => {
  it('is 4px for sm, 6px for md and lg, and 8px for xl and above at the workspace radius', () => {
    const scale = Object.fromEntries(['sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl'].map((token) => [token, resolveRadiusPx(token)]));
    expect(scale).toEqual({ sm: 4, md: 6, lg: 6, xl: 8, '2xl': 8, '3xl': 8, '4xl': 8 });
  });

  it('uses the 6px workspace radius in both theme blocks', () => {
    const css = readFileSync(join(SRC_DIR, 'themes/workspace.css'), 'utf8');
    expect(css.match(/--radius:\s*0\.375rem;/g)).toHaveLength(2);
  });

  it('uses rounded-full only where a true circle is meant', () => {
    const offenders = sourceFiles(SRC_DIR)
      .map((path) => relative(SRC_DIR, path).split('\\').join('/'))
      .filter((file) => !ROUND_ALLOWLIST.includes(file))
      .filter((file) => /\brounded-full\b/.test(readFileSync(join(SRC_DIR, file), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
