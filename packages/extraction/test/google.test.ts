import { ApiError } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createGoogleExtractor, type GoogleLikeClient } from '../src/llm/google.js';
import type { ExtractionRequest, ModelOutput } from '../src/llm/types.js';

const KEY = 'AIzaSy-TEST-SECRET-1234567890';

const field = z.strictObject({
  status: z.enum(['found', 'not_found']),
  evidence: z.string(),
  value: z.string(),
  reason: z.string(),
});
const schema = z.strictObject({ invoice_number: field, total: field });

const goodOutput: ModelOutput = {
  invoice_number: { status: 'found', evidence: 'Invoice No: 42', value: '42', reason: '' },
  total: { status: 'not_found', evidence: '', value: '', reason: 'No total on the page.' },
};

function makeReq(signal: AbortSignal = new AbortController().signal): ExtractionRequest {
  return {
    label: 'inv',
    text: 'Invoice No: 42',
    system: 'SYSTEM PROMPT',
    user: 'USER PROMPT <document>Invoice No: 42</document>',
    schema,
    schemaName: 'invoice_extraction',
    signal,
  };
}

function reply(text: string, finishReason = 'STOP', extra: Record<string, unknown> = {}) {
  return {
    candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason, index: 0 }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
    modelVersion: 'gemini-test',
    ...extra,
  };
}

type Params = { model: string; contents: unknown; config?: Record<string, unknown> };
type Behaviour = (params: Params) => Promise<unknown>;

function stub(behaviour: Behaviour) {
  const generateContent = vi.fn<(params: Params) => Promise<unknown>>((params) => behaviour(params));
  const client: GoogleLikeClient = { models: { generateContent } };
  return { client, generateContent };
}

const extractWith = (behaviour: Behaviour, req = makeReq()) =>
  createGoogleExtractor({ apiKey: KEY, model: 'gemini-test', client: stub(behaviour).client }).extract(req);

describe('createGoogleExtractor', () => {
  it('identifies itself', () => {
    const e = createGoogleExtractor({ apiKey: KEY, model: 'gemini-test', client: stub(async () => ({})).client });
    expect(e.provider).toBe('google');
    expect(e.model).toBe('gemini-test');
  });

  it('can build the real client without any network call', () => {
    expect(createGoogleExtractor({ apiKey: KEY, model: 'gemini-test' }).provider).toBe('google');
  });

  it('sends model, system instruction, user content and a JSON schema, without temperature', async () => {
    const s = stub(async () => reply(JSON.stringify(goodOutput)));
    const req = makeReq();
    await createGoogleExtractor({ apiKey: KEY, model: 'gemini-test', client: s.client }).extract(req);

    expect(s.generateContent).toHaveBeenCalledTimes(1);
    const params = s.generateContent.mock.calls[0]![0];
    expect(Object.keys(params).sort()).toEqual(['config', 'contents', 'model']);
    expect(params.model).toBe('gemini-test');
    expect(params.contents).toBe(req.user);
    const config = params.config!;
    expect(config.systemInstruction).toBe('SYSTEM PROMPT');
    expect(config.responseMimeType).toBe('application/json');
    expect(config).not.toHaveProperty('temperature');
    expect(config).not.toHaveProperty('topP');
    expect(config).not.toHaveProperty('top_p');
    expect(config).not.toHaveProperty('responseSchema');
    expect(config.abortSignal).toBeInstanceOf(AbortSignal);
    expect(config.httpOptions).toEqual({ timeout: 60_000, retryOptions: { attempts: 1 } });

    const js = config.responseJsonSchema as {
      $schema?: string;
      type: string;
      properties: Record<string, { type: string; properties: Record<string, unknown>; required: string[]; additionalProperties: boolean }>;
      required: string[];
      additionalProperties: boolean;
    };
    expect(js).not.toHaveProperty('$schema');
    expect(js.type).toBe('object');
    expect(js.additionalProperties).toBe(false);
    expect(js.required.sort()).toEqual(['invoice_number', 'total']);
    for (const name of ['invoice_number', 'total']) {
      const f = js.properties[name]!;
      expect(f.additionalProperties).toBe(false);
      expect(f.required.sort()).toEqual(['evidence', 'reason', 'status', 'value']);
      expect(Object.keys(f.properties).sort()).toEqual(['evidence', 'reason', 'status', 'value']);
    }
    expect(js.properties.invoice_number!.properties.status).toMatchObject({ enum: ['found', 'not_found'] });
  });

  it('returns the validated output with a JSON-safe request and the raw response recorded', async () => {
    const body = reply(JSON.stringify(goodOutput));
    const s = stub(async () => ({ ...body, sdkHttpResponse: { headers: { 'x-a': 'b' }, responseInternal: {} } }));
    const result = await createGoogleExtractor({ apiKey: KEY, model: 'gemini-test', client: s.client }).extract(makeReq());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toEqual(goodOutput);
    expect(result.call.provider).toBe('google');
    expect(result.call.model).toBe('gemini-test');
    expect(result.call.rawResponse).toEqual(body);
    expect(result.call.usage).toEqual({ inputTokens: 10, outputTokens: 5 });

    const sent = s.generateContent.mock.calls[0]![0];
    const request = result.call.request as { model: string; contents: string; config: Record<string, unknown> };
    expect(request.model).toBe('gemini-test');
    expect(request.contents).toBe(sent.contents);
    expect(request.config.systemInstruction).toBe('SYSTEM PROMPT');
    expect(request.config.responseJsonSchema).toEqual(sent.config!.responseJsonSchema);
    // The signal is not part of the stored request.
    expect(request.config).not.toHaveProperty('abortSignal');
    expect(JSON.parse(JSON.stringify(request))).toEqual(request);
    expect(JSON.stringify(result.call)).not.toContain(KEY);
  });

  it('ignores thought parts and joins the text parts', async () => {
    const json = JSON.stringify(goodOutput);
    const result = await extractWith(async () => ({
      candidates: [
        {
          finishReason: 'STOP',
          content: { parts: [{ text: 'thinking...', thought: true }, { text: json.slice(0, 10) }, { text: json.slice(10) }] },
        },
      ],
    }));
    expect(result.ok).toBe(true);
  });

  it('maps MAX_TOKENS to llm_truncated', async () => {
    const result = await extractWith(async () => reply('{"invoice_nu', 'MAX_TOKENS'));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatchObject({ kind: 'permanent', code: 'llm_truncated' });
    expect(result.call.rawResponse).not.toBeNull();
  });

  it.each(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'RECITATION'])('maps finish reason %s to llm_refusal', async (reason) => {
    const result = await extractWith(async () => reply('', reason));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatchObject({ kind: 'permanent', code: 'llm_refusal' });
  });

  it('maps promptFeedback.blockReason to llm_refusal', async () => {
    const result = await extractWith(async () => ({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatchObject({ kind: 'permanent', code: 'llm_refusal' });
  });

  it.each([[{}], [{ candidates: [] }]])('maps no candidates (%j) to llm_refusal', async (body) => {
    const result = await extractWith(async () => body);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('llm_refusal');
  });

  it.each([
    ['wrong shape', JSON.stringify({ invoice_number: goodOutput.invoice_number })],
    ['extra key', JSON.stringify({ ...goodOutput, extra: goodOutput.total })],
    ['bad enum', JSON.stringify({ ...goodOutput, total: { ...goodOutput.total, status: 'maybe' } })],
    ['not JSON', 'Sure! {'],
    ['empty text', ''],
  ])('maps %s to llm_invalid_output', async (_name, text) => {
    const result = await extractWith(async () => reply(text));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatchObject({ kind: 'permanent', code: 'llm_invalid_output' });
    expect(result.call.rawResponse).not.toBeNull();
  });

  describe('errors', () => {
    const apiError = (status: number, message = 'provider said no') => new ApiError({ message, status });

    it.each([
      [429, 'transient', 'llm_transient'],
      [503, 'transient', 'llm_transient'],
      [500, 'transient', 'llm_transient'],
      [400, 'permanent', 'llm_permanent'],
      [422, 'permanent', 'llm_permanent'],
    ])('HTTP %i -> %s', async (status, kind, code) => {
      const result = await extractWith(async () => {
        throw apiError(status);
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.kind).toBe(kind);
      expect(result.error.code).toBe(code);
      expect(result.error.status).toBe(status);
      expect(result.call.request).not.toBeNull();
      expect(result.call.rawResponse).toBeNull();
    });

    const invalidKeyBody = JSON.stringify({
      error: {
        code: 400,
        message: 'API key not valid. Please pass a valid API key.',
        status: 'INVALID_ARGUMENT',
        details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }],
      },
    });

    it.each([[401], [403], [400]])(
      'a rejected API key (%i) fails as llm_not_configured and says to fix LLM_API_KEY and run docker compose up -d worker',
      async (status) => {
        const result = await extractWith(async () => {
          throw apiError(status, status === 400 ? invalidKeyBody : 'denied');
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toMatchObject({ kind: 'not_configured', code: 'llm_not_configured', status });
        expect(result.error.message).toContain('LLM_API_KEY');
        expect(result.error.message).toContain('docker compose up -d worker');
        expect(result.error.message).not.toContain(KEY);
      },
    );

    it('a 400 that is not about the key stays llm_permanent', async () => {
      const body = JSON.stringify({ error: { code: 400, message: 'bad schema', details: [{ reason: 'OTHER' }] } });
      const result = await extractWith(async () => {
        throw apiError(400, body);
      });
      expect(!result.ok && result.error).toMatchObject({ kind: 'permanent', code: 'llm_permanent', status: 400 });
    });

    it('an unknown model (404) fails as llm_not_configured and names the model', async () => {
      const result = await extractWith(async () => {
        throw apiError(404, 'models/gemini-test is not found');
      });
      expect(!result.ok && result.error).toMatchObject({ kind: 'not_configured', code: 'llm_not_configured', status: 404 });
      expect(!result.ok && result.error.message).toContain('"gemini-test"');
      expect(!result.ok && result.error.message).toContain('LLM_MODEL');
    });

    it('the job signal aborting -> transient aborted', async () => {
      const controller = new AbortController();
      const result = await extractWith(
        (params) =>
          new Promise((_resolve, reject) => {
            (params.config!.abortSignal as AbortSignal).addEventListener('abort', () =>
              reject(new DOMException('This operation was aborted', 'AbortError')),
            );
            controller.abort();
          }),
        makeReq(controller.signal),
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toMatchObject({ kind: 'transient', code: 'llm_transient' });
      expect(result.error.message).toMatch(/stopped/);
    });

    it('the 60s timer firing -> llm_timeout (timer shortened)', async () => {
      const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
        const c = new AbortController();
        setTimeout(() => c.abort(new DOMException('timed out', 'TimeoutError')), 5);
        return c.signal;
      });
      try {
        const result = await extractWith(
          (params) =>
            new Promise((_resolve, reject) => {
              (params.config!.abortSignal as AbortSignal).addEventListener('abort', () =>
                reject(new DOMException('This operation was aborted', 'AbortError')),
              );
            }),
        );
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toMatchObject({ kind: 'transient', code: 'llm_timeout' });
      } finally {
        spy.mockRestore();
      }
    });

    it('a TimeoutError from the SDK -> llm_timeout', async () => {
      const result = await extractWith(async () => {
        throw new DOMException('The operation timed out', 'TimeoutError');
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('llm_timeout');
    });

    it('a fetch failure -> transient network error', async () => {
      const result = await extractWith(async () => {
        throw new TypeError('fetch failed', { cause: new Error('ECONNRESET') });
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toMatchObject({ kind: 'transient', code: 'llm_transient' });
      expect(result.error.message).toMatch(/Could not reach/);
    });

    it('an unknown Error -> permanent', async () => {
      const result = await extractWith(async () => {
        throw new Error('weird');
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toMatchObject({ kind: 'permanent', code: 'llm_permanent' });
    });

    it('never rejects, even when the stub throws a plain string or undefined', async () => {
      for (const thrown of ['just a string', undefined, null, 42]) {
        const result = await extractWith(async () => {
          throw thrown;
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error.code).toBe('llm_permanent');
      }
    });

    it('never rejects when generateContent throws synchronously or the schema is unusable', async () => {
      const client: GoogleLikeClient = {
        models: {
          generateContent: () => {
            throw new Error('sync boom');
          },
        },
      };
      expect((await createGoogleExtractor({ apiKey: KEY, model: 'm', client }).extract(makeReq())).ok).toBe(false);
      const s = stub(async () => reply('{}'));
      const bad = { ...makeReq(), schema: { not: 'a schema' } as unknown as ExtractionRequest['schema'] };
      expect((await createGoogleExtractor({ apiKey: KEY, model: 'm', client: s.client }).extract(bad)).ok).toBe(false);
      expect(s.generateContent).not.toHaveBeenCalled();
    });

    it('never leaks the API key into any returned message', async () => {
      const leaks: Array<() => unknown> = [
        () => apiError(403, `API key not valid: ${KEY}`),
        () => apiError(500, `upstream echoed ${KEY}`),
        () => new TypeError(`fetch failed for https://x?key=${KEY}`),
        () => new Error(`bad ${KEY}`),
        () => `plain ${KEY}`,
      ];
      for (const make of leaks) {
        const result = await extractWith(async () => {
          throw make();
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(JSON.stringify(result)).not.toContain(KEY);
      }
    });
  });
});
