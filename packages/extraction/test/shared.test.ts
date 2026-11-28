import { LLM_TIMEOUT_MS as CORE_LLM_TIMEOUT_MS } from '@lomi/core';
import { describe, expect, it } from 'vitest';
import { LLM_TIMEOUT_MS, timeoutError, withTimeout } from '../src/llm/shared.js';

describe('LLM call timeout', () => {
  it('is 60 s, the same as the shared constant', () => {
    expect(LLM_TIMEOUT_MS).toBe(60_000);
    expect(LLM_TIMEOUT_MS).toBe(CORE_LLM_TIMEOUT_MS);
    expect(timeoutError().message).toContain('within 60s');
  });

  it('aborts on its own timeout and reports it as a timeout', async () => {
    const { signal, timedOut } = withTimeout(new AbortController().signal, 20);
    expect(signal.aborted).toBe(false);
    await new Promise((r) => setTimeout(r, 60));
    expect(signal.aborted).toBe(true);
    expect(timedOut()).toBe(true);
  });

  it('aborts with the job signal and does not call that a timeout', () => {
    const job = new AbortController();
    const { signal, timedOut } = withTimeout(job.signal);
    expect(signal.aborted).toBe(false);
    job.abort();
    expect(signal.aborted).toBe(true);
    expect(timedOut()).toBe(false);
  });
});
