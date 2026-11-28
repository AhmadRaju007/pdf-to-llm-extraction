import type { z } from 'zod';

/** Provider-independent contract for one structured extraction call. */

export type LlmProviderName = 'anthropic' | 'openai' | 'google' | 'fake';

export type LlmErrorKind = 'transient' | 'permanent' | 'not_configured';

export type LlmErrorCode =
  | 'llm_not_configured'
  | 'llm_transient'
  | 'llm_permanent'
  | 'llm_timeout'
  | 'llm_refusal'
  | 'llm_truncated'
  | 'llm_invalid_output';

export interface LlmError {
  kind: LlmErrorKind;
  code: LlmErrorCode;
  /** Safe to show a user. Never contains the API key. */
  message: string;
  /** HTTP status from the provider, when there was one. */
  status?: number;
}

/** One field as the model returns it: all plain strings, "" when not applicable. */
export interface ModelField {
  status: 'found' | 'not_found';
  evidence: string;
  value: string;
  reason: string;
}

/** Keyed by field name from expected-fields.json. */
export type ModelOutput = Record<string, ModelField>;

export interface ExtractionRequest {
  /** Fixture label or file name. Only the fake provider uses it. */
  label: string;
  /** The version's stored, normalised text: exactly what the prompt embeds. */
  text: string;
  /** System prompt (shared across providers). */
  system: string;
  /** User prompt with the document inside delimiters (shared across providers). */
  user: string;
  /** zod schema for this document type's output (shared across providers). */
  schema: z.ZodType<ModelOutput>;
  /** Short identifier for the schema, e.g. "invoice_extraction". */
  schemaName: string;
  /** Aborted when the job loses its lease or hits its deadline. Adapters combine it with the 60s LLM timeout. */
  signal: AbortSignal;
}

/** Token counts the provider reported for one call. Only ever logged, never stored. */
export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

/** What gets stored in extraction_runs for every attempt, failed ones too. */
export interface ExtractionCallRecord {
  provider: LlmProviderName;
  model: string;
  /** The exact request body sent to the provider (never headers, never the key). */
  request: unknown;
  /** The raw response body, or null when no response arrived. */
  rawResponse: unknown;
  /** Tokens the provider reported; null or absent when no response arrived or it carried no usage. */
  usage?: LlmUsage | null;
}

export type ExtractionResult =
  | { ok: true; output: ModelOutput; call: ExtractionCallRecord }
  | { ok: false; error: LlmError; call: ExtractionCallRecord };

export interface LlmExtractor {
  readonly provider: LlmProviderName;
  readonly model: string;
  /** Never throws. Every failure is an `ok: false` result. */
  extract(req: ExtractionRequest): Promise<ExtractionResult>;
}
