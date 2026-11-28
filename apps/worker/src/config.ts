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
  reconcileBatchSize: number;
  maxDocumentChars: number;
  heartbeatFile: string;
}

export const DEFAULT_RECONCILE_BATCH_SIZE = 500;
export const DEFAULT_MAX_DOCUMENT_CHARS = 200_000;
export const DEFAULT_HEARTBEAT_FILE = '/tmp/lomi-worker-heartbeat';

function readPositiveInt(env: Record<string, string | undefined>, name: string, fallback: number): number {
  const raw = env[name];
  const parsed = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return parsed;
}

export function readWorkerEnv(env: Record<string, string | undefined>): WorkerEnv {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');
  const redisUrl = env.REDIS_URL;
  if (!redisUrl) throw new Error('REDIS_URL is not set');
  const concurrency = readPositiveInt(env, 'WORKER_CONCURRENCY', 4);
  const reconcileBatchSize = readPositiveInt(env, 'RECONCILE_BATCH_SIZE', DEFAULT_RECONCILE_BATCH_SIZE);
  const maxDocumentChars = readPositiveInt(env, 'MAX_DOCUMENT_CHARS', DEFAULT_MAX_DOCUMENT_CHARS);
  return {
    databaseUrl,
    redisUrl,
    prefix: env.BULLMQ_PREFIX && env.BULLMQ_PREFIX !== '' ? env.BULLMQ_PREFIX : undefined,
    concurrency,
    reconcileBatchSize,
    maxDocumentChars,
    heartbeatFile: env.WORKER_HEARTBEAT_FILE || DEFAULT_HEARTBEAT_FILE,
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
