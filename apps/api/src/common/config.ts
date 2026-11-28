import { MAX_UPLOAD_BYTES, SWEEP_INTERVAL_MS } from '@lomi/core';

export const CONFIG = 'APP_CONFIG';

export interface AppConfig {
  databaseUrl: string | undefined;
  redisUrl: string;
  bullmqPrefix: string | undefined;
  maxUploadBytes: number;
  sweepIntervalMs: number;
  /** `true` allows every origin. */
  webOrigin: string[] | true;
  throttleEnabled: boolean;
  throttleLimit: number;
  throttleTtlMs: number;
  /** An Express "trust proxy" value such as "uniquelocal"; undefined when unset. */
  trustProxy: string | undefined;
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return raw !== undefined && Number.isInteger(n) && n > 0 ? n : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const origins = (env.WEB_ORIGIN ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    databaseUrl: env.DATABASE_URL,
    redisUrl: env.REDIS_URL ?? 'redis://localhost:6379',
    bullmqPrefix: env.BULLMQ_PREFIX || undefined,
    maxUploadBytes: positiveInt(env.MAX_UPLOAD_BYTES, MAX_UPLOAD_BYTES),
    sweepIntervalMs: positiveInt(env.SWEEP_INTERVAL_MS, SWEEP_INTERVAL_MS),
    webOrigin: origins.length > 0 ? origins : true,
    throttleEnabled: env.THROTTLE_ENABLED !== 'false',
    throttleLimit: positiveInt(env.THROTTLE_LIMIT, 120),
    throttleTtlMs: positiveInt(env.THROTTLE_TTL_MS, 60_000),
    trustProxy: env.TRUST_PROXY || undefined,
  };
}

export function describeBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 && bytes % (1024 * 1024) === 0) return `${bytes / (1024 * 1024)} MB`;
  if (bytes >= 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
  return `${bytes} bytes`;
}
