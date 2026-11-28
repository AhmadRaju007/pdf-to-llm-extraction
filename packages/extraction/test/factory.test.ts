import { describe, expect, it } from 'vitest';
import { createExtractorFromEnv, readLlmConfig } from '../src/llm/factory.js';

describe('readLlmConfig', () => {
  it('defaults to anthropic with claude-opus-5-5', () => {
    const r = readLlmConfig({ LLM_API_KEY: 'sk-test-123456' });
    expect(r).toEqual({ ok: true, config: { provider: 'anthropic', model: 'claude-opus-5-5', apiKey: 'sk-test-123456' } });
  });

  it('honours LLM_MODEL for anthropic', () => {
    const r = readLlmConfig({ LLM_PROVIDER: 'anthropic', LLM_API_KEY: 'k-12345678', LLM_MODEL: 'claude-sonnet-5-5' });
    expect(r.ok && r.config.model).toBe('claude-sonnet-5-5');
  });

  it.each(['openai', 'google'])('%s requires LLM_MODEL', (provider) => {
    const r = readLlmConfig({ LLM_PROVIDER: provider, LLM_API_KEY: 'k-12345678' });
    expect(r).toMatchObject({ ok: false, error: { code: 'llm_not_configured', message: expect.stringContaining('LLM_MODEL') } });
  });

  it('missing key is llm_not_configured, not a throw', () => {
    const r = readLlmConfig({ LLM_PROVIDER: 'openai', LLM_MODEL: 'gpt-x' });
    expect(r).toMatchObject({ ok: false, error: { kind: 'not_configured', code: 'llm_not_configured' } });
  });

  it('unknown provider is llm_not_configured', () => {
    const r = readLlmConfig({ LLM_PROVIDER: 'mistral', LLM_API_KEY: 'k' });
    expect(r).toMatchObject({ ok: false, error: { message: expect.stringContaining('mistral') } });
  });

  it('fake needs no key', () => {
    expect(readLlmConfig({ LLM_PROVIDER: 'fake' })).toMatchObject({ ok: true, config: { provider: 'fake' } });
  });

  it('never puts the key in a message', () => {
    const r = readLlmConfig({ LLM_PROVIDER: 'google', LLM_API_KEY: 'secret-key-value' });
    expect(JSON.stringify(r)).not.toContain('secret-key-value');
  });
});

describe('createExtractorFromEnv', () => {
  it.each([
    [{ LLM_API_KEY: 'k-12345678' }, 'anthropic', 'claude-opus-5-5'],
    [{ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k-12345678', LLM_MODEL: 'm1' }, 'openai', 'm1'],
    [{ LLM_PROVIDER: 'google', LLM_API_KEY: 'k-12345678', LLM_MODEL: 'm2' }, 'google', 'm2'],
    [{ LLM_PROVIDER: 'fake' }, 'fake', 'fake-fixtures'],
  ])('switching provider is an env change only (%o)', (env, provider, model) => {
    const r = createExtractorFromEnv(env);
    expect(r).toMatchObject({ ok: true, extractor: { provider, model } });
  });
});
