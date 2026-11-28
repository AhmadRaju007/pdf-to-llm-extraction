import Anthropic, { AnthropicError, APIConnectionError, APIConnectionTimeoutError, APIError, APIUserAbortError } from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import {
  LLM_TIMEOUT_MS,
  abortedError,
  classifyStatus,
  networkError,
  redact,
  refusalError,
  timeoutError,
  toUsage,
  truncatedError,
  validateOutput,
  withTimeout,
} from './shared.js';
import type { ExtractionCallRecord, ExtractionRequest, ExtractionResult, LlmError, LlmExtractor, LlmUsage } from './types.js';

export type AnthropicEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

interface ParsedMessageLike {
  stop_reason?: string | null;
  parsed_output?: unknown;
  content?: Array<{ type: string; text?: string }>;
  usage?: { input_tokens?: number; output_tokens?: number } | null;
}

/** The slice of the SDK client we use. */
export interface AnthropicClientLike {
  messages: {
    parse(body: Record<string, unknown>, options?: { signal?: AbortSignal }): PromiseLike<ParsedMessageLike>;
  };
}

export interface AnthropicExtractorOptions {
  apiKey: string;
  model: string;
  /** Injectable stub. When given, `fetch` is not used and the raw body is the parsed message. */
  client?: AnthropicClientLike;
  /** Replaces globalThis.fetch under the real SDK (tests). */
  fetch?: typeof globalThis.fetch;
  effort?: AnthropicEffort;
  maxTokens?: number;
}

const MAX_TOKENS_CAP = 16_000;
// Headroom over a full answer (about 220 tokens for 6 fields) for long quotes and any reasoning at this effort.
const BASE_TOKENS = 2048;
const TOKENS_PER_FIELD = 1024;

function maxTokensForFields(fieldCount: number): number {
  return Math.min(MAX_TOKENS_CAP, BASE_TOKENS + TOKENS_PER_FIELD * fieldCount);
}

const jsonSafe = (v: unknown): unknown => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const redactJson = (v: unknown, key: string): unknown =>
  v === null ? null : JSON.parse(redact(JSON.stringify(v), key));

const parseJsonOrText = (t: string | null): unknown => {
  if (t === null) return null;
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
};

export function createAnthropicExtractor(opts: AnthropicExtractorOptions): LlmExtractor {
  const effort = opts.effort ?? 'medium';
  const baseFetch = opts.fetch;

  return {
    provider: 'anthropic',
    model: opts.model,
    async extract(req: ExtractionRequest): Promise<ExtractionResult> {
      const clean = (m: string): string => redact(m, opts.apiKey);
      // Per-call state: concurrent calls never share a captured body.
      let captured: string | null = null;
      let request: unknown = null;
      let fallbackRaw: unknown = null;
      let usage: LlmUsage | null = null;
      const record = (): ExtractionCallRecord => ({
        provider: 'anthropic',
        model: opts.model,
        request: redactJson(request, opts.apiKey),
        rawResponse: redactJson(captured === null ? fallbackRaw : parseJsonOrText(captured), opts.apiKey),
        usage,
      });
      const fail = (error: LlmError): ExtractionResult => ({
        ok: false,
        error: { ...error, message: clean(error.message) },
        call: record(),
      });
      const client: AnthropicClientLike =
        opts.client ??
        (new Anthropic({
          apiKey: opts.apiKey,
          maxRetries: 0,
          timeout: LLM_TIMEOUT_MS,
          fetch: async (url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
            const res = await (baseFetch ?? globalThis.fetch)(url, init);
            captured = await res.clone().text();
            return res;
          },
        }) as unknown as AnthropicClientLike);
      const { signal, timedOut } = withTimeout(req.signal);
      try {
        const format = zodOutputFormat(req.schema);
        const fieldCount = Object.keys((format.schema as { properties?: object }).properties ?? {}).length;
        const body = {
          model: opts.model,
          max_tokens: opts.maxTokens ?? maxTokensForFields(fieldCount),
          system: req.system,
          messages: [{ role: 'user', content: req.user }],
          output_config: { format, effort },
        };
        request = jsonSafe(body);
        const msg = await client.messages.parse(body, { signal });
        fallbackRaw = jsonSafe(msg);
        usage = toUsage(msg.usage?.input_tokens, msg.usage?.output_tokens);

        if (msg.stop_reason === 'refusal') return fail(refusalError());
        if (msg.stop_reason === 'max_tokens') return fail(truncatedError());

        if (msg.parsed_output === null || msg.parsed_output === undefined) {
          const text = (msg.content ?? [])
            .filter((b) => b.type === 'text')
            .map((b) => b.text ?? '')
            .join('');
          const v = validateOutput(req.schema, parseJsonOrText(text));
          return v.ok ? { ok: true, output: v.output, call: record() } : fail(v.error);
        }
        const v = validateOutput(req.schema, msg.parsed_output);
        return v.ok ? { ok: true, output: v.output, call: record() } : fail(v.error);
      } catch (err) {
        if (err instanceof APIConnectionTimeoutError) return fail(timeoutError());
        if (err instanceof APIUserAbortError || (err instanceof Error && err.name === 'AbortError')) {
          return fail(timedOut() ? timeoutError() : abortedError());
        }
        if (err instanceof APIConnectionError) return fail(networkError(clean(err.message)));
        if (err instanceof APIError && typeof err.status === 'number') {
          if (captured === null && err.error !== undefined) fallbackRaw = jsonSafe(err.error);
          return fail(classifyStatus(err.status, clean(err.message), opts.model));
        }
        if (err instanceof AnthropicError) {
          // parse() failed on a 200: invalid or truncated JSON. The captured body says which.
          const stop = (parseJsonOrText(captured) as { stop_reason?: string } | null)?.stop_reason;
          if (stop === 'max_tokens') return fail(truncatedError());
          if (stop === 'refusal') return fail(refusalError());
          return fail({
            kind: 'permanent',
            code: 'llm_invalid_output',
            message: `The model's answer could not be parsed as the expected JSON. ${clean(err.message).slice(0, 300)}`,
          });
        }
        const message = err instanceof Error ? err.message : String(err);
        return fail({
          kind: 'permanent',
          code: 'llm_permanent',
          message: `Unexpected error calling the model: ${message}`,
        });
      }
    },
  };
}
