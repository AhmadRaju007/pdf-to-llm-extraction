import {
  HEARTBEAT_MS,
  JOB_DEADLINE_MS,
  LEASE_SECONDS,
  SWEEP_INTERVAL_MS,
} from '@lomi/core';

export type { Logger } from '@lomi/logger';

export interface WorkerTimings {
  leaseSeconds: number;
  heartbeatMs: number;
  sweepIntervalMs: number;
  jobDeadlineMs: number;
  /** Delay before a transient failure is tried again, by attempt number. */
  retryDelayMs: (attempt: number) => number;
}

export const DEFAULT_TIMINGS: WorkerTimings = {
  leaseSeconds: LEASE_SECONDS,
  heartbeatMs: HEARTBEAT_MS,
  sweepIntervalMs: SWEEP_INTERVAL_MS,
  jobDeadlineMs: JOB_DEADLINE_MS,
  retryDelayMs: (attempt) => 2_000 * attempt,
};

export interface WorkerEnv {
  databaseUrl: string;
  redisUrl: string;
  prefix: string | undefined;
  concurrency: number;
}

export function readWorkerEnv(env: Record<string, string | undefined>): WorkerEnv {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');
  const redisUrl = env.REDIS_URL;
  if (!redisUrl) throw new Error('REDIS_URL is not set');
  const raw = env.WORKER_CONCURRENCY;
  const parsed = raw === undefined || raw === '' ? 4 : Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`WORKER_CONCURRENCY must be a positive integer, got "${raw}"`);
  }
  return {
    databaseUrl,
    redisUrl,
    prefix: env.BULLMQ_PREFIX && env.BULLMQ_PREFIX !== '' ? env.BULLMQ_PREFIX : undefined,
    concurrency: parsed,
  };
}

/** An error that carries a stable code (and an HTTP status) the way the LLM adapters report them. */
export class CodedError extends Error {
  readonly code: string;
  readonly status: number | undefined;
  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'CodedError';
    this.code = code;
    this.status = status;
  }
}

// Errors are logged raw as `{ err }`: the `err` serializer in @lomi/logger keeps only type, message, stack, code and
// status, so request or response bodies a provider SDK or ioredis hangs on an error never reach a line.
