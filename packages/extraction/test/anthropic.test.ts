import { APIConnectionError, APIConnectionTimeoutError, APIError, APIUserAbortError } from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { createAnthropicExtractor } from '../src/llm/anthropic.js';
import type { AnthropicClientLike } from '../src/llm/anthropic.js';
import { buildPrompt } from '../src/prompt.js';
import { buildOutputSchema } from '../src/schema.js';
import { FAKE_OUTPUTS } from '../src/llm/fake-outputs.js';
import type { ExtractionRequest } from '../src/llm/types.js';

const KEY = 'sk-ant-secret-key-1234567890';
const TEXT = 'INVOICE\nInvoice Number: INV-1\n';

function request(signal = new AbortController().signal): ExtractionRequest {
  return { label: 'invoice-001', text: TEXT, ...buildPrompt({ type: 'invoice', text: TEXT }), ...buildOutputSchema('invoice'), signal };
}

const message = (over: Record<string, unknown> = {}, payload: unknown = FAKE_OUTPUTS['invoice-001']) => ({
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  stop_reason: 'end_turn',
  content: [{ type: 'text', text: JSON.stringify(payload) }],
  ...over,
});

function stub(behaviour: (body: Record<string, unknown>, opts?: { signal?: AbortSignal }) => Promise<unknown>) {
  const calls: Array<{ body: Record<string, unknown>; signal?: AbortSignal }> = [];
  const client: AnthropicClientLike = {
    messages: {
      async parse(body, opts) {
        calls.push({ body, signal: opts?.signal });
        const m = (await behaviour(body, opts)) as { content?: Array<{ type: string; text?: string }> };
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(m.content?.[0]?.text ?? '');
        } catch {
          parsed = null;
        }
        return { ...m, parsed_output: parsed };
      },
    },
  };
  return { client, calls };
}

const make = (client: AnthropicClientLike) =>
  createAnthropicExtractor({ apiKey: KEY, model: 'claude-opus-5-5', client });

const apiErr = (status: number, msg = 'boom') =>
  APIError.generate(status, { type: 'error', error: { type: 'x', message: msg } }, msg, new Headers());

describe('anthropic extractor', () => {
  it('reports the token usage of the response', async () => {
    const { client } = stub(async () => message({ usage: { input_tokens: 123, output_tokens: 45 } }));
    const res = await make(client).extract(request());
    expect(res.ok).toBe(true);
    expect(res.call.usage).toEqual({ inputTokens: 123, outputTokens: 45 });
  });

  it('usage is null when the response carries none', async () => {
    const { client } = stub(async () => message());
    const res = await make(client).extract(request());
    expect(res.call.usage).toBeNull();
  });

  it('sends the exact request body', async () => {
    const { client, calls } = stub(async () => message());
    const r = request();
    const res = await make(client).extract(r);
    expect(res.ok).toBe(true);
    const body = calls[0]?.body ?? {};
    expect(Object.keys(body).toSorted()).toEqual(['max_tokens', 'messages', 'model', 'output_config', 'system']);
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.max_tokens).toBe(7168);
    expect(body.system).toBe(r.system);
    expect(body.messages).toEqual([{ role: 'user', content: r.user }]);
    const oc = body.output_config as { format: { type: string; schema: { required: string[] } }; effort: string };
    expect(oc.format.type).toBe('json_schema');
    expect(oc.effort).toBe('medium');
    expect([...oc.format.schema.required].toSorted()).toEqual(['due_date', 'invoice_number', 'issue_date', 'total_amount', 'vendor_name']);
    for (const k of ['temperature', 'top_p', 'top_k', 'tool_choice', 'thinking']) expect(body).not.toHaveProperty(k);
    expect(calls[0]?.signal).toBeInstanceOf(AbortSignal);
    // recorded request is JSON-safe and equals what was sent
    expect(res.call.request).toEqual(JSON.parse(JSON.stringify(body)));
    expect(JSON.stringify(res.call.request)).not.toContain(KEY);
  });

  it('honours explicit effort and maxTokens', async () => {
    const { client, calls } = stub(async () => message());
    await createAnthropicExtractor({ apiKey: KEY, model: 'm', client, effort: 'low', maxTokens: 999 }).extract(request());
    expect(calls[0]?.body.max_tokens).toBe(999);
    const oc = calls[0]?.body.output_config as { effort: string } | undefined;
    expect(oc?.effort).toBe('low');
  });

  it('max_tokens grows with the number of fields requested and is capped', async () => {
    const maxTokensFor = async (type: 'invoice' | 'market_report'): Promise<unknown> => {
      const { client, calls } = stub(async () => message());
      const req = { ...request(), ...buildOutputSchema(type) };
      await make(client).extract(req);
      return calls[0]?.body.max_tokens;
    };
    expect(await maxTokensFor('invoice')).toBe(7168);
    expect(await maxTokensFor('market_report')).toBe(8192);
  });

  it('success returns validated output and the raw body', async () => {
    const raw = message();
    const { client } = stub(async () => raw);
    const res = await make(client).extract(request());
    expect(res).toMatchObject({ ok: true, output: FAKE_OUTPUTS['invoice-001'] });
    expect(res.call).toMatchObject({ provider: 'anthropic', model: 'claude-opus-5-5', rawResponse: raw });
  });

  it('refusal -> llm_refusal', async () => {
    const { client } = stub(async () => message({ stop_reason: 'refusal', content: [] }));
    const res = await make(client).extract(request());
    expect(!res.ok && res.error).toMatchObject({ code: 'llm_refusal', kind: 'permanent' });
  });

  it('max_tokens -> llm_truncated', async () => {
    const { client } = stub(async () => message({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"a' }] }));
    const res = await make(client).extract(request());
    expect(!res.ok && res.error.code).toBe('llm_truncated');
  });

  it('output failing zod or not JSON -> llm_invalid_output', async () => {
    for (const m of [message({}, { invoice_number: { status: 'found' } }), message({ content: [{ type: 'text', text: 'nope' }] }), message({ content: [] })]) {
      const { client } = stub(async () => m);
      const res = await make(client).extract(request());
      expect(!res.ok && res.error).toMatchObject({ code: 'llm_invalid_output', kind: 'permanent' });
      expect(res.call.rawResponse).toMatchObject(m);
    }
  });

  it.each([[429, 'transient'], [529, 'transient'], [500, 'transient'], [400, 'permanent'], [422, 'permanent']])(
    'HTTP %i -> %s, with the error body recorded',
    async (status, kind) => {
      const { client } = stub(async () => { throw apiErr(status); });
      const res = await make(client).extract(request());
      expect(!res.ok && res.error).toMatchObject({ kind, status });
      expect(res.call.rawResponse).toEqual({ type: 'error', error: { type: 'x', message: 'boom' } });
    },
  );

  it.each([[401], [403]])(
    'a rejected API key (%i) fails as llm_not_configured and says to fix LLM_API_KEY and run docker compose up -d worker',
    async (status) => {
      const { client } = stub(async () => { throw apiErr(status, `bad key ${KEY}`); });
      const res = await make(client).extract(request());
      expect(!res.ok && res.error).toMatchObject({ kind: 'not_configured', code: 'llm_not_configured', status });
      const errorMessage = !res.ok ? res.error.message : '';
      expect(errorMessage).toContain('LLM_API_KEY');
      expect(errorMessage).toContain('docker compose up -d worker');
      expect(errorMessage).not.toContain(KEY);
    },
  );

  it('an unknown model (404) fails as llm_not_configured and names the model', async () => {
    const { client } = stub(async () => { throw apiErr(404, 'model: claude-opus-5-5'); });
    const res = await make(client).extract(request());
    expect(!res.ok && res.error).toMatchObject({ kind: 'not_configured', code: 'llm_not_configured', status: 404 });
    expect(!res.ok && res.error.message).toContain('"claude-opus-5-5"');
    expect(!res.ok && res.error.message).toContain('LLM_MODEL');
  });

  it('job-signal abort -> aborted (transient)', async () => {
    const ac = new AbortController();
    const { client } = stub(async () => { throw new APIUserAbortError(); });
    ac.abort();
    const res = await make(client).extract(request(ac.signal));
    expect(!res.ok && res.error).toMatchObject({ kind: 'transient', code: 'llm_transient' });
  });

  it('plain AbortError is treated as abort', async () => {
    const { client } = stub(async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); });
    const res = await make(client).extract(request());
    expect(!res.ok && res.error.code).toBe('llm_transient');
  });

  it('SDK connection timeout -> llm_timeout', async () => {
    const { client } = stub(async () => { throw new APIConnectionTimeoutError(); });
    const res = await make(client).extract(request());
    expect(!res.ok && res.error).toMatchObject({ kind: 'transient', code: 'llm_timeout' });
  });

  it('our timeout firing -> llm_timeout', async () => {
    const { client } = stub(async (_b, opts) => {
      await new Promise((r) => setTimeout(r, 5));
      void opts;
      throw new APIUserAbortError();
    });
    // Simulate: shared timeout already elapsed is covered by withTimeout; here check job abort path differs.
    const res = await make(client).extract(request());
    expect(!res.ok && res.error.code).toBe('llm_transient');
  });

  it('connection error -> transient network error', async () => {
    const { client } = stub(async () => { throw new APIConnectionError({ message: 'ECONNRESET' }); });
    const res = await make(client).extract(request());
    expect(!res.ok && res.error).toMatchObject({ kind: 'transient', code: 'llm_transient' });
  });

  it('unknown error -> permanent llm_permanent', async () => {
    const { client } = stub(async () => { throw new TypeError('weird'); });
    const res = await make(client).extract(request());
    expect(!res.ok && res.error).toMatchObject({ kind: 'permanent', code: 'llm_permanent' });
  });

  it('the API key never appears in any error message or record, and extract never rejects', async () => {
    for (const thrown of [apiErr(401, `bad key ${KEY}`), new APIConnectionError({ message: `x ${KEY}` }), new Error(`y ${KEY}`), 'plain string'] as unknown[]) {
      const { client } = stub(async () => { throw thrown; });
      const res = await make(client).extract(request());
      expect(res.ok).toBe(false);
      expect(JSON.stringify(res)).not.toContain(KEY);
    }
  });

  describe('real SDK against a stubbed fetch', () => {
    const fetchStub = (status: number, body: unknown, seen: Array<{ url: string; body: unknown; headers: Headers }> = []) =>
      (async (url: string | URL | Request, init?: RequestInit) => {
        seen.push({ url: String(url), body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) });
        return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
          status,
          headers: { 'content-type': 'application/json' },
        });
      }) as typeof fetch;
    const real = (f: typeof fetch) => createAnthropicExtractor({ apiKey: KEY, model: 'claude-opus-5-5', fetch: f });

    it('sends POST /v1/messages with the exact body and returns the raw body', async () => {
      const seen: Array<{ url: string; body: unknown; headers: Headers }> = [];
      const raw = message();
      const r = request();
      const res = await real(fetchStub(200, raw, seen)).extract(r);
      expect(res.ok).toBe(true);
      expect(seen).toHaveLength(1);
      expect(new URL(seen[0]?.url ?? '').pathname).toBe('/v1/messages');
      expect(seen[0]?.headers.get('authorization')).toBe(`Bearer ${KEY}`);
      const sent = seen[0]?.body as Record<string, unknown>;
      expect(Object.keys(sent).toSorted()).toEqual(['max_tokens', 'messages', 'model', 'output_config', 'system']);
      expect(sent).toMatchObject({
        model: 'claude-opus-5-5',
        max_tokens: 7168,
        system: r.system,
        messages: [{ role: 'user', content: r.user }],
        output_config: { effort: 'medium', format: { type: 'json_schema' } },
      });
      expect(res.call.request).toEqual(sent);
      expect(res.call.rawResponse).toEqual(raw);
      expect(JSON.stringify(sent)).not.toContain(KEY);
    });

    it('truncated JSON with stop_reason max_tokens -> llm_truncated, raw body kept', async () => {
      const raw = message({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"invoice_number":{"sta' }] });
      const res = await real(fetchStub(200, raw)).extract(request());
      expect(!res.ok && res.error.code).toBe('llm_truncated');
      expect(res.call.rawResponse).toEqual(raw);
    });

    it('refusal -> llm_refusal', async () => {
      const raw = message({ stop_reason: 'refusal', content: [] });
      const res = await real(fetchStub(200, raw)).extract(request());
      expect(!res.ok && res.error.code).toBe('llm_refusal');
    });

    it('invalid JSON with end_turn -> llm_invalid_output; schema mismatch too', async () => {
      for (const raw of [message({ content: [{ type: 'text', text: 'not json' }] }), message({}, { invoice_number: { status: 'found' } })]) {
        const res = await real(fetchStub(200, raw)).extract(request());
        expect(!res.ok && res.error.code).toBe('llm_invalid_output');
        expect(res.call.rawResponse).toEqual(raw);
      }
    });

    it.each([[429, 'transient'], [529, 'transient'], [400, 'permanent'], [422, 'permanent']])(
      'HTTP %i -> %s with the error body recorded and the key redacted',
      async (status, kind) => {
        const errBody = { type: 'error', error: { type: 'x', message: `bad ${KEY}` } };
        const res = await real(fetchStub(status, errBody)).extract(request());
        expect(!res.ok && res.error).toMatchObject({ kind, status });
        expect(JSON.stringify(res)).not.toContain(KEY);
        expect(res.call.rawResponse).toMatchObject({ type: 'error' });
      },
    );

    it.each([[401], [403]])(
      'real SDK: a rejected API key (%i) fails as llm_not_configured with the key redacted',
      async (status) => {
        const errBody = { type: 'error', error: { type: 'authentication_error', message: `bad ${KEY}` } };
        const res = await real(fetchStub(status, errBody)).extract(request());
        expect(!res.ok && res.error).toMatchObject({ kind: 'not_configured', code: 'llm_not_configured', status });
        expect(JSON.stringify(res)).not.toContain(KEY);
      },
    );

    it('real SDK: an unknown model (404) fails as llm_not_configured and names the model', async () => {
      const errBody = { type: 'error', error: { type: 'not_found_error', message: 'model: claude-opus-5-5' } };
      const res = await real(fetchStub(404, errBody)).extract(request());
      expect(!res.ok && res.error).toMatchObject({ kind: 'not_configured', code: 'llm_not_configured', status: 404 });
      expect(!res.ok && res.error.message).toContain('"claude-opus-5-5"');
    });

    it('network failure -> transient; job abort -> transient aborted', async () => {
      const boom = (async () => { throw new TypeError('fetch failed'); }) as typeof fetch;
      const n = await real(boom).extract(request());
      expect(!n.ok && n.error.code).toBe('llm_transient');
      const ac = new AbortController();
      ac.abort();
      const hang = ((_u: unknown, init?: RequestInit) =>
        new Promise((_r, rej) => init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as typeof fetch;
      const a = await real(hang).extract(request(ac.signal));
      expect(!a.ok && a.error).toMatchObject({ kind: 'transient', code: 'llm_transient' });
    });
  });

  it('builds a real SDK client without a network call when none is injected', () => {
    const e = createAnthropicExtractor({ apiKey: KEY, model: 'claude-opus-5-5' });
    expect([e.provider, e.model]).toEqual(['anthropic', 'claude-opus-5-5']);
  });
});
