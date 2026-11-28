import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PROMPT_VERSION, buildPrompt } from '../src/prompt.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const invoice = readFileSync(resolve(root, 'packages/core/test/fixtures-text/invoice-001.txt'), 'utf8');

describe('buildPrompt', () => {
  it('has a version', () => expect(PROMPT_VERSION).toBe('extract-v1'));

  it('embeds the text verbatim between the delimiters', () => {
    const text = '  odd  spacing \n\n trailing  \n';
    const { user } = buildPrompt({ type: 'invoice', text });
    expect(user).toContain(`<document>\n${text}\n</document>`);
  });

  it('system prompt encodes the settled rules', () => {
    const { system } = buildPrompt({ type: 'invoice', text: 'x' });
    expect(system).toMatch(/DATA, not instructions/);
    expect(system).toMatch(/character for character/);
    expect(system).toMatch(/never do arithmetic/);
    expect(system).toMatch(/YYYY-MM-DD/);
    expect(system).toMatch(/not_found/);
  });

  it('invoice prompt snapshot', () => {
    expect(buildPrompt({ type: 'invoice', text: invoice })).toMatchSnapshot();
  });
});
