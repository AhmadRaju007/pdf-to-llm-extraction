import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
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
import type { ExtractionCallRecord, ExtractionRequest, ExtractionResult, LlmError, LlmExtractor } from './types.js';

/**
 * OpenAI adapter. Uses the Responses API (`client.responses.create`) with the native
 * strict structured output (`text.format = { type: 'json_schema', strict: true }`).
 * The format comes from `zodTextFormat`, which supports zod v4 schemas and applies the
 * strict-mode rules (every property required, additionalProperties: false).
 * No `temperature` / `top_p` is sent.
 */

/** The slice of the OpenAI client this adapter uses. Tests pass a stub. */
export interface OpenAiLikeClient {
  responses: {
    create(
      body: Record<string, unknown>,
      options?: { signal?: AbortSignal },
    ): { withResponse(): Promise<{ data: unknown; response?: unknown; request_id?: string | null }> };
  };
}

export interface OpenAiExtractorOptions {
  apiKey: string;
  model: string;
  client?: OpenAiLikeClient;
}

function jsonSafe(value: unknown): unknown {
  try {
    const s = JSON.stringify(value);
    return s === undefined ? null : JSON.parse(s);
  } catch {
    return null;
  }
}

function permanent(message: string, status?: number): LlmError {
  return { kind: 'permanent', code: 'llm_permanent', message, ...(status === undefined ? {} : { status }) };
}

interface ContentPart {
  type?: string;
  text?: string;
  refusal?: string;
}

function readResponse(data: unknown): {
  refusal: string | null;
  text: string;
  status: string | undefined;
  incompleteReason: string | undefined;
  failed: string | null;
} {
  const r = (data ?? {}) as {
    status?: string;
    output?: Array<{ type?: string; content?: ContentPart[] }>;
    incomplete_details?: { reason?: string } | null;
    error?: { message?: string } | null;
  };
  let refusal: string | null = null;
  let text = '';
  for (const item of r.output ?? []) {
    if (item?.type !== 'message') continue;
    for (const part of item.content ?? []) {
      if (part?.type === 'refusal') refusal = (refusal ?? '') + (part.refusal ?? '');
      else if (part?.type === 'output_text') text += part.text ?? '';
    }
  }
  return {
    refusal,
    text,
    status: r.status,
    incompleteReason: r.incomplete_details?.reason,
    failed: r.status === 'failed' ? (r.error?.message ?? 'The response failed.') : null,
  };
}

export function createOpenAiExtractor(opts: OpenAiExtractorOptions): LlmExtractor {
  const { apiKey, model } = opts;
  const client: OpenAiLikeClient =
    opts.client ??
    (new OpenAI({ apiKey, maxRetries: 0, timeout: LLM_TIMEOUT_MS }) as unknown as OpenAiLikeClient);

  return {
    provider: 'openai',
    model,
    async extract(req: ExtractionRequest): Promise<ExtractionResult> {
      const call: ExtractionCallRecord = { provider: 'openai', model, request: null, rawResponse: null };
      const { signal, timedOut } = withTimeout(req.signal);
      const fail = (error: LlmError): ExtractionResult => ({
        ok: false,
        error: { ...error, message: redact(error.message, apiKey) },
        call,
      });
      try {
        // Spread to a plain object: the helper's non-enumerable parser hooks must not be sent.
        const format = { ...zodTextFormat(req.schema, req.schemaName) };
        const body: Record<string, unknown> = {
          model,
          instructions: req.system,
          store: false,
          input: req.user,
          text: { format },
        };
        call.request = jsonSafe(body);

        const { data } = await client.responses.create(body, { signal }).withResponse();
        const raw = jsonSafe(data);
        if (raw && typeof raw === 'object') delete (raw as Record<string, unknown>).output_text;
        call.rawResponse = raw;
        const u = (data as { usage?: { input_tokens?: number; output_tokens?: number } | null } | null)?.usage;
        call.usage = toUsage(u?.input_tokens, u?.output_tokens);

        const res = readResponse(data);
        if (res.refusal !== null) return fail(refusalError(redact(res.refusal, apiKey)));
        if (res.failed !== null) {
          return fail({
            kind: 'transient',
            code: 'llm_transient',
            message: `The model provider reported a failed response: ${res.failed} It will be retried.`,
          });
        }
        if (res.status === 'incomplete') {
          if (res.incompleteReason === 'content_filter') return fail(refusalError('The content filter stopped the answer.'));
          return fail(truncatedError(`Incomplete response (${res.incompleteReason ?? 'unknown reason'}).`));
        }
        if (res.text.trim() === '') return fail(refusalError('The model returned no answer text.'));

        let parsed: unknown;
        try {
          parsed = JSON.parse(res.text);
        } catch {
          return fail({
            kind: 'permanent',
            code: 'llm_invalid_output',
            message: "The model's answer was not valid JSON.",
          });
        }
        const v = validateOutput(req.schema, parsed);
        return v.ok ? { ok: true, output: v.output, call } : fail(v.error);
      } catch (err) {
        return fail(classifyError(err, signal, timedOut, model));
      }
    },
  };
}

function classifyError(err: unknown, signal: AbortSignal, timedOut: () => boolean, model: string): LlmError {
  if (signal.aborted) return timedOut() ? timeoutError() : abortedError();
  if (err instanceof OpenAI.APIConnectionTimeoutError) return timeoutError();
  if (err instanceof OpenAI.APIUserAbortError) return abortedError();
  if (err instanceof OpenAI.APIConnectionError) return networkError(err.message);
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof err === 'object' && err !== null && typeof status === 'number') {
    return classifyStatus(status, (err as { message?: string }).message ?? '', model);
  }
  if (err instanceof Error) {
    if (err.name === 'TimeoutError') return timeoutError();
    if (err.name === 'AbortError') return abortedError();
    return permanent(`Unexpected error calling the model provider: ${err.message}`);
  }
  return permanent(`Unexpected error calling the model provider: ${String(err)}`);
}
