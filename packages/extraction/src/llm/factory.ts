import { createAnthropicExtractor } from './anthropic.js';
import { createFakeExtractor, fakeOptionsFromEnv } from './fake.js';
import { createGoogleExtractor } from './google.js';
import { createOpenAiExtractor } from './openai.js';
import { notConfiguredError } from './shared.js';
import type { LlmError, LlmExtractor, LlmProviderName } from './types.js';

export const DEFAULT_PROVIDER: LlmProviderName = 'anthropic';
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5';
const PROVIDERS: readonly LlmProviderName[] = ['anthropic', 'openai', 'google', 'fake'];

export interface LlmConfig {
  provider: LlmProviderName;
  model: string;
  apiKey: string;
}

type Env = Record<string, string | undefined>;

const clean = (v: string | undefined): string => (v ?? '').trim();

/**
 * Reads LLM_PROVIDER (default anthropic), LLM_API_KEY and LLM_MODEL (optional for
 * anthropic, required for openai and google). There are no provider-named env
 * vars: the one key is passed explicitly to whichever SDK is chosen. A bad
 * config is a result, not a throw, so the worker still boots and each job
 * fails visibly with llm_not_configured.
 */
export function readLlmConfig(env: Env): { ok: true; config: LlmConfig } | { ok: false; error: LlmError } {
  const raw = clean(env.LLM_PROVIDER).toLowerCase() || DEFAULT_PROVIDER;
  if (!(PROVIDERS as readonly string[]).includes(raw)) {
    return {
      ok: false,
      error: notConfiguredError(
        `LLM_PROVIDER "${raw}" is not supported. Use one of: ${PROVIDERS.join(', ')}. Fix the setting, then run \`docker compose up -d worker\` (a restart does not reload .env); failed documents are retried automatically.`,
      ),
    };
  }
  const provider = raw as LlmProviderName;
  if (provider === 'fake') return { ok: true, config: { provider, model: 'fake-fixtures', apiKey: '' } };

  const apiKey = clean(env.LLM_API_KEY);
  if (!apiKey) {
    return {
      ok: false,
      error: notConfiguredError(
        `LLM_API_KEY is not set for provider "${provider}". Set it, then run \`docker compose up -d worker\` (a restart does not reload .env); failed documents are retried automatically.`,
      ),
    };
  }
  const model = clean(env.LLM_MODEL) || (provider === 'anthropic' ? DEFAULT_ANTHROPIC_MODEL : '');
  if (!model) {
    return {
      ok: false,
      error: notConfiguredError(
        `LLM_MODEL is required for provider "${provider}". Set it, then run \`docker compose up -d worker\` (a restart does not reload .env); failed documents are retried automatically.`,
      ),
    };
  }
  return { ok: true, config: { provider, model, apiKey } };
}

export function createExtractor(config: LlmConfig, env: Env = {}): LlmExtractor {
  switch (config.provider) {
    case 'anthropic':
      return createAnthropicExtractor({ apiKey: config.apiKey, model: config.model });
    case 'openai':
      return createOpenAiExtractor({ apiKey: config.apiKey, model: config.model });
    case 'google':
      return createGoogleExtractor({ apiKey: config.apiKey, model: config.model });
    case 'fake':
      return createFakeExtractor(fakeOptionsFromEnv(env));
  }
}

/** Switching provider is an env change only. */
export function createExtractorFromEnv(
  env: Env,
): { ok: true; extractor: LlmExtractor } | { ok: false; error: LlmError } {
  const cfg = readLlmConfig(env);
  if (!cfg.ok) return cfg;
  return { ok: true, extractor: createExtractor(cfg.config, env) };
}
