import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { UNPDF_VERSION, parsePdf, safeParsePdf } from '../src/parse.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const labels = ['invoice-001', 'invoice-001.v2', 'lease-excerpt-001', 'market-report-excerpt-001'];
const pdf = (l: string) => new Uint8Array(readFileSync(resolve(root, `fixtures/documents/${l}.pdf`)));
const snapshot = (l: string) => readFileSync(resolve(root, `packages/core/test/fixtures-text/${l}.txt`), 'utf8');

describe('parsePdf', () => {
  it.each(labels)('%s: fresh parse equals its snapshot byte for byte', async (label) => {
    const { text, warnings } = await parsePdf(pdf(label));
    expect(Buffer.from(text, 'utf8').equals(Buffer.from(snapshot(label), 'utf8'))).toBe(true);
    expect(warnings).toEqual([]);
  });

  it('keeps the line break between "twenty-four (24)" and "months" in the lease', async () => {
    const { text } = await parsePdf(pdf('lease-excerpt-001'));
    expect(text).toContain('twenty-four (24)\nmonths');
  });

  it('invoice v1 contains the total', async () => {
    const { text } = await parsePdf(pdf('invoice-001'));
    expect(text).toContain('Total Due:');
    expect(text).toContain('$5,230.29');
  });

  it('every visual line ends with a newline', async () => {
    const { text } = await parsePdf(pdf('invoice-001'));
    expect(text.endsWith('\n')).toBe(true);
  });

  it('reports the parser with the unpdf version, matching the installed package', async () => {
    const { parser } = await parsePdf(pdf('invoice-001'));
    expect(parser).toMatch(/^unpdf@2\.2\.3 \(pdfjs \d+\.\d+\.\d+\)$/);
    const installed = JSON.parse(
      readFileSync(resolve(root, 'packages/extraction/node_modules/unpdf/package.json'), 'utf8'),
    ) as { version: string };
    expect(installed.version).toBe(UNPDF_VERSION);
  });

  it('does not mutate the caller bytes', async () => {
    const b = pdf('invoice-001');
    const copy = b.slice();
    await parsePdf(b);
    expect(b).toEqual(copy);
  });
});

describe('safeParsePdf', () => {
  it('returns ok for a real PDF', async () => {
    const r = await safeParsePdf(pdf('invoice-001'));
    expect(r.ok).toBe(true);
  });

  it('maps garbage bytes to invalid_file', async () => {
    const r = await safeParsePdf(new TextEncoder().encode('this is definitely not a pdf'));
    expect(r).toMatchObject({ ok: false, error: { code: 'invalid_file', message: expect.stringMatching(/.+/) } });
  });

  it('maps empty input to invalid_file', async () => {
    const r = await safeParsePdf(new Uint8Array());
    expect(r).toMatchObject({ ok: false, error: { code: 'invalid_file' } });
  });
});

describe('safeParsePdf failure kinds', () => {
  const fixtureFile = (name: string) =>
    new Uint8Array(readFileSync(resolve(root, `packages/extraction/test/fixtures/${name}`)));

  it('a password-protected PDF is kind "password"', async () => {
    const r = await safeParsePdf(fixtureFile('password-protected.pdf'));
    expect(r).toMatchObject({ ok: false, error: { code: 'invalid_file', kind: 'password' } });
  });

  it('the first half of a real invoice is kind "damaged"', async () => {
    const whole = pdf('invoice-001');
    const r = await safeParsePdf(whole.slice(0, whole.length >> 1));
    expect(r).toMatchObject({ ok: false, error: { kind: 'damaged' } });
  });

  it('bytes that are not a PDF are kind "damaged"', async () => {
    const r = await safeParsePdf(new TextEncoder().encode('this is not a pdf at all'));
    expect(r).toMatchObject({ ok: false, error: { kind: 'damaged' } });
  });

  it('a readable PDF still parses', async () => {
    expect((await safeParsePdf(pdf('invoice-001'))).ok).toBe(true);
  });
});
