import OpenAI from 'openai';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createOpenAiExtractor, type OpenAiLikeClient } from '../src/llm/openai.js';
import type { ExtractionRequest, ModelOutput } from '../src/llm/types.js';

const KEY = 'sk-test-SECRET-1234567890abcdef';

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

function messageResponse(text: string, extra: Record<string, unknown> = {}) {
  return {
    id: 'resp_1',
    object: 'response',
    status: 'completed',
    incomplete_details: null,
    output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }],
    ...extra,
  };
}

type Behaviour = (body: Record<string, unknown>, opts?: { signal?: AbortSignal }) => Promise<unknown>;

function stub(behaviour: Behaviour) {
  const create = vi.fn<OpenAiLikeClient['responses']['create']>((body, opts) => ({
    withResponse: async () => ({ data: await behaviour(body, opts), response: {}, request_id: 'req_1' }),
  }));
  const client: OpenAiLikeClient = { responses: { create } };
  return { client, create };
}

const extractWith = (behaviour: Behaviour, req = makeReq()) => {
  const s = stub(behaviour);
  return createOpenAiExtractor({ apiKey: KEY, model: 'gpt-test', client: s.client }).extract(req);
};

describe('createOpenAiExtractor', () => {
  it('identifies itself', () => {
    const e = createOpenAiExtractor({ apiKey: KEY, model: 'gpt-test', client: stub(async () => ({})).client });
    expect(e.provider).toBe('openai');
    expect(e.model).toBe('gpt-test');
  });

  it('can build the real client without any network call', () => {
    const e = createOpenAiExtractor({ apiKey: KEY, model: 'gpt-test' });
    expect(e.provider).toBe('openai');
  });

  it('sends a strict json_schema Responses request without temperature or top_p', async () => {
    const s = stub(async () => messageResponse(JSON.stringify(goodOutput)));
    const e = createOpenAiExtractor({ apiKey: KEY, model: 'gpt-test', client: s.client });
    const req = makeReq();
    await e.extract(req);

    expect(s.create).toHaveBeenCalledTimes(1);
    const body = s.create.mock.calls[0]![0];
    expect(Object.keys(body).sort()).toEqual(['input', 'instructions', 'model', 'store', 'text']);
    expect(body.model).toBe('gpt-test');
    expect(body.instructions).toBe('SYSTEM PROMPT');
    expect(body.input).toBe(req.user);
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('top_p');

    const format = (body.text as { format: Record<string, unknown> }).format;
    expect(format.type).toBe('json_schema');
    expect(format.name).toBe('invoice_extraction');
    expect(format.strict).toBe(true);
    const js = format.schema as {
      type: string;
      properties: Record<string, { type: string; properties: Record<string, unknown>; required: string[]; additionalProperties: boolean }>;
      required: string[];
      additionalProperties: boolean;
    };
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
    // The body must be plain JSON: no parser hooks, no functions.
    expect(JSON.parse(JSON.stringify(body))).toEqual(body);
  });

  it('passes a signal to the SDK call', async () => {
    const s = stub(async () => messageResponse(JSON.stringify(goodOutput)));
    await createOpenAiExtractor({ apiKey: KEY, model: 'm', client: s.client }).extract(makeReq());
    expect(s.create.mock.calls[0]![1]!.signal).toBeInstanceOf(AbortSignal);
  });

  it('returns the validated output with request and raw response recorded', async () => {
    const rawBody = messageResponse(JSON.stringify(goodOutput), { usage: { input_tokens: 10, output_tokens: 5 } });
    const s = stub(async () => rawBody);
    const result = await createOpenAiExtractor({ apiKey: KEY, model: 'gpt-test', client: s.client }).extract(makeReq());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.output).toEqual(goodOutput);
    expect(result.call.provider).toBe('openai');
    expect(result.call.model).toBe('gpt-test');
    expect(result.call.request).toEqual(JSON.parse(JSON.stringify(s.create.mock.calls[0]![0])));
    expect(result.call.rawResponse).toEqual(rawBody);
    expect(result.call.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
    expect(JSON.stringify(result.call)).not.toContain(KEY);
  });

  it('drops the SDK-added output_text convenience field from the stored raw response', async () => {
    const result = await extractWith(async () => messageResponse(JSON.stringify(goodOutput), { output_text: 'dup' }));
    expect(result.call.rawResponse).not.toHaveProperty('output_text');
  });

  it('maps a refusal content part to llm_refusal', async () => {
    const result = await extractWith(async () => ({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'refusal', refusal: "I can't help with that." }] }],
    }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('llm_refusal');
    expect(result.error.kind).toBe('permanent');
    expect(result.call.rawResponse).not.toBeNull();
  });

  it('maps incomplete/max_output_tokens to llm_truncated', async () => {
    const result = await extractWith(async () => ({
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
      output: [{ type: 'message', content: [{ type: 'output_text', text: '{"invoice_nu' }] }],
    }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('llm_truncated');
    expect(result.error.kind).toBe('permanent');
  });

  it('maps incomplete/content_filter to llm_refusal', async () => {
    const result = await extractWith(async () => ({
      status: 'incomplete',
      incomplete_details: { reason: 'content_filter' },
      output: [],
    }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('llm_refusal');
  });

  it('treats a failed response as transient', async () => {
    const result = await extractWith(async () => ({ status: 'failed', error: { code: 'server_error', message: 'boom' }, output: [] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.kind).toBe('transient');
  });

  it('maps a response with no answer text to llm_refusal', async () => {
    const result = await extractWith(async () => ({ status: 'completed', output: [] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('llm_refusal');
  });

  it.each([
    ['wrong shape', JSON.stringify({ invoice_number: goodOutput.invoice_number })],
    ['extra key', JSON.stringify({ ...goodOutput, extra: goodOutput.total })],
    ['bad enum', JSON.stringify({ ...goodOutput, total: { ...goodOutput.total, status: 'maybe' } })],
    ['not JSON', 'here is your answer: {'],
  ])('maps %s to llm_invalid_output', async (_name, text) => {
    const result = await extractWith(async () => messageResponse(text));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('llm_invalid_output');
    expect(result.error.kind).toBe('permanent');
    expect(result.call.rawResponse).not.toBeNull();
  });

  describe('errors', () => {
    const apiError = (status: number, message = 'provider said no') =>
      OpenAI.APIError.generate(status, { message }, message, new Headers());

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

    it.each([[401], [403]])(
      'a rejected API key (%i) fails as llm_not_configured and says to fix LLM_API_KEY and run docker compose up -d worker',
      async (status) => {
        const result = await extractWith(async () => {
          throw apiError(status, `Incorrect API key provided: ${KEY}`);
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toMatchObject({ kind: 'not_configured', code: 'llm_not_configured', status });
        expect(result.error.message).toContain('LLM_API_KEY');
        expect(result.error.message).toContain('docker compose up -d worker');
        expect(result.error.message).not.toContain(KEY);
      },
    );

    it('an unknown model (404) fails as llm_not_configured and names the model', async () => {
      const result = await extractWith(async () => {
        throw apiError(404, 'The model `gpt-test` does not exist');
      });
      expect(!result.ok && result.error).toMatchObject({ kind: 'not_configured', code: 'llm_not_configured', status: 404 });
      expect(!result.ok && result.error.message).toContain('"gpt-test"');
      expect(!result.ok && result.error.message).toContain('LLM_MODEL');
    });

    it('the SDK connection timeout -> llm_timeout', async () => {
      const result = await extractWith(async () => {
        throw new OpenAI.APIConnectionTimeoutError();
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toMatchObject({ kind: 'transient', code: 'llm_timeout' });
    });

    it('the job signal aborting -> transient aborted', async () => {
      const controller = new AbortController();
      const result = await extractWith(
        (_body, opts) =>
          new Promise((_resolve, reject) => {
            opts!.signal!.addEventListener('abort', () => reject(new OpenAI.APIUserAbortError()));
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
          (_body, opts) =>
            new Promise((_resolve, reject) => {
              opts!.signal!.addEventListener('abort', () => reject(new OpenAI.APIUserAbortError()));
            }),
        );
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error).toMatchObject({ kind: 'transient', code: 'llm_timeout' });
      } finally {
        spy.mockRestore();
      }
    });

    it('a connection error -> transient network error', async () => {
      const result = await extractWith(async () => {
        throw new OpenAI.APIConnectionError({ message: 'Connection error.', cause: new Error('ECONNRESET') });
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

    it('never rejects when create() itself throws synchronously', async () => {
      const client: OpenAiLikeClient = {
        responses: {
          create: () => {
            throw new Error('sync boom');
          },
        },
      };
      const result = await createOpenAiExtractor({ apiKey: KEY, model: 'm', client }).extract(makeReq());
      expect(result.ok).toBe(false);
    });

    it('never rejects when the schema cannot be converted', async () => {
      const s = stub(async () => messageResponse('{}'));
      const bad = { ...makeReq(), schema: { not: 'a schema' } as unknown as ExtractionRequest['schema'] };
      const result = await createOpenAiExtractor({ apiKey: KEY, model: 'm', client: s.client }).extract(bad);
      expect(result.ok).toBe(false);
      expect(s.create).not.toHaveBeenCalled();
    });

    it('never leaks the API key into any returned message', async () => {
      const leaks: Array<() => unknown> = [
        () => apiError(401, `Incorrect API key provided: ${KEY}`),
        () => apiError(500, `upstream echoed ${KEY}`),
        () => new OpenAI.APIConnectionError({ message: `failed with key ${KEY}` }),
        () => new Error(`bad ${KEY}`),
        () => `plain ${KEY}`,
      ];
      for (const make of leaks) {
        const result = await extractWith(async () => {
          throw make();
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error.message).not.toContain(KEY);
        expect(JSON.stringify(result)).not.toContain(KEY);
      }
      const refused = await extractWith(async () => ({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'refusal', refusal: `no ${KEY}` }] }],
      }));
      expect(refused.ok ? '' : refused.error.message).not.toContain(KEY);
    });
  });
});
