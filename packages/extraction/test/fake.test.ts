import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildPrompt } from '../src/prompt.js';
import { buildOutputSchema } from '../src/schema.js';
import { FAKE_OUTPUTS } from '../src/llm/fake-outputs.js';
import { createFakeExtractor, fakeOptionsFromEnv, resetFakeState } from '../src/llm/fake.js';
import type { ExtractionRequest } from '../src/llm/types.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const text = (l: string) => readFileSync(resolve(root, `packages/core/test/fixtures-text/${l}.txt`), 'utf8');
const typeOf = (l: string) => (l.startsWith('invoice') ? 'invoice' : l.startsWith('lease') ? 'lease' : 'market_report');

function req(label: string, t = text(label), signal = new AbortController().signal): ExtractionRequest {
  const type = typeOf(label);
  const p = buildPrompt({ type, text: t });
  return { label, text: t, ...p, ...buildOutputSchema(type), signal };
}

beforeEach(() => resetFakeState());

describe('fake extractor', () => {
  it('has provider and model', () => {
    const f = createFakeExtractor();
    expect([f.provider, f.model]).toEqual(['fake', 'fake-fixtures']);
  });

  it.each(Object.keys(FAKE_OUTPUTS))('%s: returns its canned output that satisfies the schema', async (label) => {
    const r = req(label);
    const res = await createFakeExtractor().extract(r);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.output).toEqual(FAKE_OUTPUTS[label]);
    expect(r.schema.safeParse(res.output).success).toBe(true);
    expect(res.call.rawResponse).toEqual(res.output);
    expect(res.call.usage).toBeNull();
    expect(res.call.request).toEqual({ label, schemaName: r.schemaName, system: r.system, user: r.user });
  });

  it.each(Object.keys(FAKE_OUTPUTS))('%s: detected by text when the label is unknown', async (label) => {
    const res = await createFakeExtractor().extract({ ...req(label), label: 'upload.pdf' });
    expect(res.ok && res.output).toEqual(FAKE_OUTPUTS[label]);
  });

  it('unknown text: every field not_found', async () => {
    const r = { ...req('invoice-001', 'random words'), label: 'x' };
    const res = await createFakeExtractor().extract(r);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(Object.keys(res.output).toSorted()).toEqual(
      ['due_date', 'invoice_number', 'issue_date', 'total_amount', 'vendor_name'],
    );
    for (const f of Object.values(res.output)) {
      expect(f).toEqual({ status: 'not_found', evidence: '', value: '', reason: 'fake provider: unknown document' });
    }
  });

  it('a file named like an Object.prototype member (constructor) gets the same answer as any unknown file', async () => {
    const unknownText = 'random words';
    const plain = await createFakeExtractor().extract({ ...req('invoice-001', unknownText), label: 'x' });
    const inherited = await createFakeExtractor().extract({ ...req('invoice-001', unknownText), label: 'constructor' });
    expect(plain.ok).toBe(true);
    expect(inherited.ok && inherited.output).toEqual(plain.ok && plain.output);
  });

  it('delay waits, and aborts promptly', async () => {
    const ac = new AbortController();
    const t0 = Date.now();
    const p = createFakeExtractor({ delayMs: 5000 }).extract(req('invoice-001', text('invoice-001'), ac.signal));
    setTimeout(() => ac.abort(), 20);
    const res = await p;
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(!res.ok && res.error.code).toBe('llm_transient');
    const t1 = Date.now();
    const ok = await createFakeExtractor({ delayMs: 60 }).extract(req('invoice-001'));
    expect(ok.ok).toBe(true);
    expect(Date.now() - t1).toBeGreaterThanOrEqual(50);
  });

  it('fail_once: first call per label+text is transient, later calls succeed', async () => {
    const f = createFakeExtractor({ mode: 'fail_once' });
    const a = await f.extract(req('invoice-001'));
    expect(!a.ok && a.error).toMatchObject({ kind: 'transient', code: 'llm_transient' });
    expect((await f.extract(req('invoice-001'))).ok).toBe(true);
    expect((await f.extract(req('invoice-001.v2'))).ok).toBe(false);
  });

  it('invent_quote: total_amount gets a hallucinated quote', async () => {
    const res = await createFakeExtractor({ mode: 'invent_quote' }).extract(req('invoice-001'));
    expect(res.ok && res.output.total_amount).toEqual({
      status: 'found', evidence: 'Total Due: $9,999.00', value: '9999.00', reason: '',
    });
  });

  it('invent_quote on a lease uses the first money field', async () => {
    const res = await createFakeExtractor({ mode: 'invent_quote' }).extract(req('lease-excerpt-001'));
    expect(res.ok && res.output.monthly_rent?.value).toBe('9999.00');
  });

  it('fakeOptionsFromEnv parses and defaults', () => {
    expect(fakeOptionsFromEnv({ LLM_FAKE_DELAY_MS: '250', LLM_FAKE_MODE: 'fail_once' })).toEqual({ delayMs: 250, mode: 'fail_once' });
    expect(fakeOptionsFromEnv({ LLM_FAKE_DELAY_MS: 'abc', LLM_FAKE_MODE: 'nope' })).toEqual({ delayMs: 0, mode: 'ok' });
    expect(fakeOptionsFromEnv({})).toEqual({ delayMs: 0, mode: 'ok' });
  });
});
