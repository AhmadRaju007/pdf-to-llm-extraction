import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_DIR = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

describe('container edges', () => {
  it('are drawn by a border, never by an outline-as-ring that a clipping parent cuts off', () => {
    const offenders = sourceFiles(SRC_DIR)
      .map((path) => relative(SRC_DIR, path).split('\\').join('/'))
      .filter((file) => readFileSync(join(SRC_DIR, file), 'utf8').includes('ring-foreground/'));
    expect(offenders).toEqual([]);
  });

  it('the resizable handle is a transparent gutter, so it never doubles a card border', () => {
    const handle = readFileSync(join(SRC_DIR, 'components/ui/resizable.tsx'), 'utf8').split('function ResizableHandle')[1] ?? '';
    const separatorClasses = handle.split('{withHandle')[0] ?? '';
    expect(separatorClasses).not.toContain('bg-border');
  });
});
