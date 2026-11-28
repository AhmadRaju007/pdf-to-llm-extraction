import { ApiError, GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  LLM_TIMEOUT_MS,
  abortedError,
  apiKeyRejectedError,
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
 * Google Gemini adapter. Uses `ai.models.generateContent` with
 * `responseMimeType: 'application/json'` and `responseJsonSchema` (the SDK's documented
 * field for plain JSON Schema; `responseSchema` is the older OpenAPI-subset form).
 * The schema is `z.toJSONSchema(req.schema)`. No `temperature` is sent.
 */

export interface GoogleLikeClient {
  models: {
    generateContent(params: { model: string; contents: unknown; config?: Record<string, unknown> }): Promise<unknown>;
  };
}

export interface GoogleExtractorOptions {
  apiKey: string;
  model: string;
  client?: GoogleLikeClient;
}

/** Finish reasons where Gemini withheld the answer on policy grounds. */
const REFUSAL_FINISH_REASONS = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'RECITATION', 'SPII']);

interface GeminiResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
  promptFeedback?: { blockReason?: string; blockReasonMessage?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

function jsonSafe(value: unknown): unknown {
  try {
    const s = JSON.stringify(value);
    return s === undefined ? null : JSON.parse(s);
  } catch {
    return null;
  }
}

function permanent(message: string): LlmError {
  return { kind: 'permanent', code: 'llm_permanent', message };
}

export function createGoogleExtractor(opts: GoogleExtractorOptions): LlmExtractor {
  const { apiKey, model } = opts;
  const client: GoogleLikeClient =
    opts.client ?? (new GoogleGenAI({ apiKey }) as unknown as GoogleLikeClient);

  return {
    provider: 'google',
    model,
    async extract(req: ExtractionRequest): Promise<ExtractionResult> {
      const call: ExtractionCallRecord = { provider: 'google', model, request: null, rawResponse: null };
      const { signal, timedOut } = withTimeout(req.signal);
      const fail = (error: LlmError): ExtractionResult => ({
        ok: false,
        error: { ...error, message: redact(error.message, apiKey) },
        call,
      });
      try {
        const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(req.schema) as Record<string, unknown>;
        // JSON-safe part of the request. abortSignal is added only to the object actually sent.
        const request = {
          model,
          contents: req.user,
          config: {
            systemInstruction: req.system,
            responseMimeType: 'application/json',
            responseJsonSchema: jsonSchema,
            // One attempt: the job queue owns retries.
            httpOptions: { timeout: LLM_TIMEOUT_MS, retryOptions: { attempts: 1 } },
          },
        };
        call.request = jsonSafe(request);

        const response = await client.models.generateContent({
          ...request,
          config: { ...request.config, abortSignal: signal },
        });
        // sdkHttpResponse holds only headers and the live fetch Response: not part of the body.
        const raw = jsonSafe(response);
        if (raw && typeof raw === 'object') delete (raw as Record<string, unknown>).sdkHttpResponse;
        call.rawResponse = raw;

        const r = (response ?? {}) as GeminiResponse;
        call.usage = toUsage(r.usageMetadata?.promptTokenCount, r.usageMetadata?.candidatesTokenCount);
        const block = r.promptFeedback?.blockReason;
        if (block) return fail(refusalError(`The prompt was blocked (${block}).`));
        const candidate = r.candidates?.[0];
        if (!candidate) return fail(refusalError('The model returned no candidates.'));
        const finish = candidate.finishReason;
        if (finish === 'MAX_TOKENS') return fail(truncatedError('Finish reason MAX_TOKENS.'));
        if (finish && REFUSAL_FINISH_REASONS.has(finish)) return fail(refusalError(`Finish reason ${finish}.`));

        const text = (candidate.content?.parts ?? [])
          .filter((p) => p.thought !== true)
          .map((p) => p.text ?? '')
          .join('');
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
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

/** Google answers 400 with ErrorInfo reason API_KEY_INVALID in the JSON body the SDK puts in the message. */
function reportsInvalidApiKey(message: string): boolean {
  try {
    const body = JSON.parse(message) as { error?: { details?: Array<{ reason?: unknown }> } };
    const details = body.error?.details ?? [];
    return details.some((detail) => detail.reason === 'API_KEY_INVALID');
  } catch {
    return false;
  }
}

function classifyError(err: unknown, signal: AbortSignal, timedOut: () => boolean, model: string): LlmError {
  if (signal.aborted) return timedOut() ? timeoutError() : abortedError();
  const status = (err as { status?: unknown } | null)?.status;
  if (err instanceof ApiError || (typeof err === 'object' && err !== null && typeof status === 'number')) {
    const message = (err as { message?: string }).message ?? '';
    if (status === 400 && reportsInvalidApiKey(message)) return apiKeyRejectedError(400);
    return classifyStatus(status as number, message, model);
  }
  if (err instanceof Error) {
    if (err.name === 'TimeoutError') return timeoutError();
    if (err.name === 'AbortError') return abortedError();
    // fetch() failures surface as TypeError('fetch failed') with a cause such as ECONNRESET.
    if (err instanceof TypeError || /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|socket|network/i.test(err.message)) {
      return networkError(err.message);
    }
    return permanent(`Unexpected error calling the model provider: ${err.message}`);
  }
  return permanent(`Unexpected error calling the model provider: ${String(err)}`);
}
