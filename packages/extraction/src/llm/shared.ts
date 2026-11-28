import type { z } from 'zod';
import type { LlmError, LlmUsage, ModelOutput } from './types.js';

/** Shared by every adapter: the 60s LLM timeout. */
export const LLM_TIMEOUT_MS = 60_000;

/**
 * One signal that aborts on the job signal or after `timeoutMs`.
 * `timedOut()` tells the two apart after an abort.
 */
export function withTimeout(
  jobSignal: AbortSignal,
  timeoutMs: number = LLM_TIMEOUT_MS,
): { signal: AbortSignal; timedOut: () => boolean } {
  const timeout = AbortSignal.timeout(timeoutMs);
  return {
    signal: AbortSignal.any([jobSignal, timeout]),
    timedOut: () => timeout.aborted && !jobSignal.aborted,
  };
}

/** The closing sentence of every not-configured message. */
export const FIX_ENV_AND_RESTART =
  'run `docker compose up -d worker` (a restart does not reload .env); failed documents are retried automatically.';

const isAuthStatus = (status: number): boolean => status === 401 || status === 403;
const isTransientStatus = (status: number): boolean =>
  status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;

export const apiKeyRejectedError = (status: number): LlmError => ({
  kind: 'not_configured',
  code: 'llm_not_configured',
  status,
  message: `The model provider rejected the API key (HTTP ${status}). Check LLM_API_KEY, then ${FIX_ENV_AND_RESTART}`,
});

export const unknownModelError = (status: number, model: string): LlmError => ({
  kind: 'not_configured',
  code: 'llm_not_configured',
  status,
  message: `The model provider does not know the model "${model}" (HTTP ${status}). Check LLM_MODEL, then ${FIX_ENV_AND_RESTART}`,
});

/** HTTP status -> not configured, transient or permanent. 408, 409, 425, 429 and 5xx are worth retrying. */
export function classifyStatus(status: number, message: string, model: string): LlmError {
  if (isAuthStatus(status)) return apiKeyRejectedError(status);
  if (status === 404) return unknownModelError(status, model);
  if (isTransientStatus(status)) {
    return { kind: 'transient', code: 'llm_transient', status, message: `The model provider returned HTTP ${status}. It will be retried. ${message}`.trim() };
  }
  return { kind: 'permanent', code: 'llm_permanent', status, message: `The model provider rejected the request with HTTP ${status}. ${message}`.trim() };
}

export const timeoutError = (ms: number = LLM_TIMEOUT_MS): LlmError => ({
  kind: 'transient',
  code: 'llm_timeout',
  message: `The model did not answer within ${Math.round(ms / 1000)}s. It will be retried.`,
});

export const abortedError = (): LlmError => ({
  kind: 'transient',
  code: 'llm_transient',
  message: 'The extraction was stopped before the model answered (lease lost or deadline reached).',
});

export const networkError = (detail: string): LlmError => ({
  kind: 'transient',
  code: 'llm_transient',
  message: `Could not reach the model provider: ${detail}. It will be retried.`,
});

export const refusalError = (detail = ''): LlmError => ({
  kind: 'permanent',
  code: 'llm_refusal',
  message: `The model refused to answer. ${detail}`.trim(),
});

export const truncatedError = (detail = ''): LlmError => ({
  kind: 'permanent',
  code: 'llm_truncated',
  message: `The model's answer was cut off before it finished. ${detail}`.trim(),
});

export const notConfiguredError = (message: string): LlmError => ({
  kind: 'not_configured',
  code: 'llm_not_configured',
  message,
});

/** zod-validate whatever the SDK parsed. Shared by every adapter. */
export function validateOutput(
  schema: z.ZodType<ModelOutput>,
  parsed: unknown,
): { ok: true; output: ModelOutput } | { ok: false; error: LlmError } {
  const r = schema.safeParse(parsed);
  if (r.success) return { ok: true, output: r.data };
  const first = r.error.issues[0];
  const where = first ? `${first.path.join('.') || '(root)'}: ${first.message}` : 'unknown issue';
  return {
    ok: false,
    error: {
      kind: 'permanent',
      code: 'llm_invalid_output',
      message: `The model's answer did not match the expected shape (${where}).`,
    },
  };
}

/** Never let an API key leak into a stored or displayed message. */
export function redact(message: string, apiKey: string | undefined): string {
  if (!apiKey || apiKey.length < 8) return message;
  return message.split(apiKey).join('[redacted]');
}

/** Token usage from a provider's counts, or null when either is missing. */
export function toUsage(inputTokens: unknown, outputTokens: unknown): LlmUsage | null {
  return typeof inputTokens === 'number' && typeof outputTokens === 'number' ? { inputTokens, outputTokens } : null;
}
