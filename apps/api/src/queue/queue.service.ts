import { EXTRACTION_JOB_OPTIONS, EXTRACTION_QUEUE, extractionJobId } from '@lomi/core';
import type { ExtractionJobData } from '@lomi/core';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { CONFIG } from '../common/config.js';
import type { AppConfig } from '../common/config.js';
import { AppLogger } from '../logging/app-logger.js';

const ENQUEUE_TIMEOUT_MS = 2_000;
const PING_TIMEOUT_MS = 500;
const ERROR_LOG_EVERY_MS = 30_000;

/**
 * BullMQ wake-up jobs only. Postgres owns every status, so a lost job is
 * never a lost document. Nothing here throws or hangs the request path: the
 * connection has no offline queue (commands fail fast) and enqueue is bounded
 * by a deadline.
 */
@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly connection: Redis;
  private readonly queue: Queue<ExtractionJobData>;
  private lastErrorLog = 0;

  constructor(
    @Inject(CONFIG) config: AppConfig,
    @Inject(AppLogger) private readonly logs: AppLogger,
  ) {
    this.connection = new Redis(config.redisUrl, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      retryStrategy: (times) => Math.min(times * 250, 3_000),
    });
    this.connection.on('error', (e: Error) => this.logRedisError(e));
    this.queue = new Queue<ExtractionJobData>(EXTRACTION_QUEUE, {
      connection: this.connection,
      ...(config.bullmqPrefix ? { prefix: config.bullmqPrefix } : {}),
    });
    this.queue.on('error', (e: Error) => this.logRedisError(e));
  }

  /**
   * Adds the wake-up job. Never rejects and never takes longer than ~2s, so
   * callers on the request path just `void` it.
   */
  async enqueue(versionId: string, attempt: number): Promise<boolean> {
    const deadline = Date.now() + ENQUEUE_TIMEOUT_MS;
    try {
      if (!(await this.whenReady(deadline - Date.now()))) {
        this.logs.current.warn({ versionId, attempt, reason: 'redis not ready' }, 'enqueue failed');
        return false;
      }
      await withTimeout(
        this.queue.add('extract', { versionId, attempt }, {
          jobId: extractionJobId(versionId, attempt),
          ...EXTRACTION_JOB_OPTIONS,
        }),
        Math.max(deadline - Date.now(), 1),
      );
      return true;
    } catch (e) {
      this.logs.current.warn({ versionId, attempt, err: e }, 'enqueue failed');
      return false;
    }
  }

  /** 'ok' only if Redis answers a PING right now. */
  async redisStatus(): Promise<'ok' | 'down'> {
    if (this.connection.status !== 'ready') return 'down';
    try {
      await withTimeout(this.connection.ping(), PING_TIMEOUT_MS);
      return 'ok';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await withTimeout(this.queue.close(), 2_000);
    } catch {
      // closing a queue on a dead connection can fail; nothing to do
    }
    this.connection.disconnect();
  }

  private whenReady(waitMs: number): Promise<boolean> {
    if (this.connection.status === 'ready') return Promise.resolve(true);
    if (waitMs <= 0) return Promise.resolve(false);
    return new Promise((resolve) => {
      const done = (value: boolean): void => {
        clearTimeout(timer);
        this.connection.off('ready', onReady);
        resolve(value);
      };
      const onReady = (): void => done(true);
      const timer = setTimeout(() => done(false), waitMs);
      this.connection.on('ready', onReady);
    });
  }

  private logRedisError(e: Error): void {
    const now = Date.now();
    if (now - this.lastErrorLog < ERROR_LOG_EVERY_MS) return;
    this.lastErrorLog = now;
    this.logs.root.warn({ err: e }, 'redis error');
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}
