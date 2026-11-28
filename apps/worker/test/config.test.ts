import { HEARTBEAT_MS, JOB_DEADLINE_MS, LEASE_SECONDS, SWEEP_INTERVAL_MS } from '@lomi/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMINGS, readWorkerEnv } from '../src/config.js';

describe('DEFAULT_TIMINGS (what production runs with; the test harness uses faster ones)', () => {
  it('retries after 2 s, 4 s, 6 s', () => {
    expect([1, 2, 3].map((attempt) => DEFAULT_TIMINGS.retryDelayMs(attempt))).toEqual([2000, 4000, 6000]);
  });

  it('has a 180 s job deadline, a 30 s lease and a 10 s heartbeat', () => {
    expect(DEFAULT_TIMINGS.jobDeadlineMs).toBe(180_000);
    expect(DEFAULT_TIMINGS.leaseSeconds).toBe(30);
    expect(DEFAULT_TIMINGS.heartbeatMs).toBe(10_000);
    expect(DEFAULT_TIMINGS.sweepIntervalMs).toBe(5_000);
  });

  it('takes its values from the shared constants', () => {
    expect(DEFAULT_TIMINGS).toMatchObject({
      leaseSeconds: LEASE_SECONDS,
      heartbeatMs: HEARTBEAT_MS,
      sweepIntervalMs: SWEEP_INTERVAL_MS,
      jobDeadlineMs: JOB_DEADLINE_MS,
    });
  });

  it('renews the lease several times before it expires', () => {
    expect(DEFAULT_TIMINGS.heartbeatMs * 2).toBeLessThan(DEFAULT_TIMINGS.leaseSeconds * 1000);
  });
});

describe('MAX_DOCUMENT_CHARS', () => {
  const base = { DATABASE_URL: 'postgresql://x', REDIS_URL: 'redis://x' };

  it('defaults to 200000 and reads a positive integer from the environment', () => {
    expect(readWorkerEnv(base).maxDocumentChars).toBe(200_000);
    expect(readWorkerEnv({ ...base, MAX_DOCUMENT_CHARS: '5000' }).maxDocumentChars).toBe(5000);
  });

  it('rejects a value that is not a positive integer', () => {
    expect(() => readWorkerEnv({ ...base, MAX_DOCUMENT_CHARS: '0' })).toThrow('MAX_DOCUMENT_CHARS');
  });
});
