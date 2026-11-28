import {
  HEARTBEAT_MS,
  JOB_DEADLINE_MS,
  LEASE_SECONDS,
  SWEEP_INTERVAL_MS,
} from '@lomi/core';

export type Logger = (level: 'info' | 'warn' | 'error', message: string, fields?: Record<string, unknown>) => void;

/** One JSON line per log call on stdout/stderr. */
export const consoleLogger: Logger = (level, message, fields) => {
  const line = JSON.stringify({ level, message, ...fields, at: new Date().toISOString() });
  if (level === 'error') console.error(line);
  else console.log(line);
};

export const silentLogger: Logger = () => {};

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

export function errorFields(err: unknown): Record<string, unknown> {
  return err instanceof Error ? { error: err.message, stack: err.stack } : { error: String(err) };
}
