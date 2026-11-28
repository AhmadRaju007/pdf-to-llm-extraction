import { EXTRACTION_JOB_OPTIONS, EXTRACTION_QUEUE, extractionJobId } from '@lomi/core';
import type { ExtractionJobData } from '@lomi/core';
import type { PrismaClient } from '@lomi/db';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { createLogger } from '@lomi/logger';
import { DEFAULT_MAX_DOCUMENT_CHARS, DEFAULT_TIMINGS } from './config.js';
import type { Logger, WorkerTimings } from './config.js';
import type { LlmError, LlmExtractor } from './llm.js';
import { createProcessor } from './processor.js';
import type { Outcome } from './processor.js';
import { createReconciler } from './reconciler.js';

export interface WorkerRuntimeOptions extends Partial<WorkerTimings> {
  prisma: PrismaClient;
  redisUrl: string;
  /** Exactly one of these: a working extractor, or the reason there is none. */
  extractor?: LlmExtractor;
  extractorError?: LlmError;
  prefix?: string;
  concurrency?: number;
  log?: Logger;
  reconcileBatchSize?: number;
  maxDocumentChars?: number;
  heartbeatFile?: string;
}

export interface WorkerRuntime {
  start(): Promise<void>;
  /** Graceful: stop taking jobs, release running versions back to queued, disconnect. */
  stop(): Promise<void>;
  /** Claim and process one version now, without going through the queue. */
  processVersion(versionId: string, attempt?: number): Promise<Outcome>;
  reconcileOnce(): Promise<void>;
  /** Test hook that simulates a dead process: no heartbeats, no writes, no release. */
  crash(): Promise<void>;
}

const JOB_NAME = 'extract';
const STOP_WAIT_MS = 10_000;
const STARTUP_WAIT_MS = 2_000;

export function createWorkerRuntime(opts: WorkerRuntimeOptions): WorkerRuntime {
  const { prisma } = opts;
  const log = opts.log ?? createLogger({ name: 'worker', env: process.env });
  const timings: WorkerTimings = {
    leaseSeconds: opts.leaseSeconds ?? DEFAULT_TIMINGS.leaseSeconds,
    heartbeatMs: opts.heartbeatMs ?? DEFAULT_TIMINGS.heartbeatMs,
    sweepIntervalMs: opts.sweepIntervalMs ?? DEFAULT_TIMINGS.sweepIntervalMs,
    jobDeadlineMs: opts.jobDeadlineMs ?? DEFAULT_TIMINGS.jobDeadlineMs,
    retryDelayMs: opts.retryDelayMs ?? DEFAULT_TIMINGS.retryDelayMs,
  };
  const concurrency = opts.concurrency ?? 4;
  const prefix = opts.prefix;

  // BullMQ workers need maxRetriesPerRequest null on their connection.
  const workerConnection = new Redis(opts.redisUrl, { maxRetriesPerRequest: null });
  const queueConnection = new Redis(opts.redisUrl);
  for (const c of [workerConnection, queueConnection]) c.on('error', (err) => log.warn({ err: err }, 'redis error'));
  const queue = new Queue<ExtractionJobData>(EXTRACTION_QUEUE, {
    connection: queueConnection,
    ...(prefix ? { prefix } : {}),
  });
  let worker: Worker<ExtractionJobData> | null = null;
  let tickTimer: NodeJS.Timeout | null = null;
  let tickRunning: Promise<void> = Promise.resolve();
  let stopped = false;

  /** Adds a wake-up job. The same id twice is a no-op. Redis trouble is logged, the reconciler retries. */
  async function enqueue(versionId: string, attempt: number, delayMs = 0): Promise<void> {
    try {
      await queue.add(
        JOB_NAME,
        { versionId, attempt },
        {
          ...EXTRACTION_JOB_OPTIONS,
          jobId: extractionJobId(versionId, attempt),
          ...(delayMs > 0 ? { delay: delayMs } : {}),
        },
      );
    } catch (err) {
      log.warn({ versionId, attempt, err: err }, 'enqueue failed');
    }
  }

  const processor = createProcessor({
    prisma,
    extractor: opts.extractor,
    extractorError: opts.extractorError,
    timings,
    maxDocumentChars: opts.maxDocumentChars ?? DEFAULT_MAX_DOCUMENT_CHARS,
    log,
    enqueue,
  });
  const reconciler = createReconciler({
    prisma,
    log,
    enqueue,
    ...(opts.reconcileBatchSize ? { batchSize: opts.reconcileBatchSize } : {}),
    ...(opts.heartbeatFile ? { heartbeatFile: opts.heartbeatFile } : {}),
  });

  function scheduleTick(): void {
    if (stopped) return;
    tickTimer = setTimeout(() => {
      tickRunning = reconciler.safeReconcile().finally(scheduleTick);
    }, timings.sweepIntervalMs);
  }

  async function start(): Promise<void> {
    worker = new Worker<ExtractionJobData>(
      EXTRACTION_QUEUE,
      async (job) => {
        await processor.processVersion(job.data.versionId, job.data.attempt);
      },
      { connection: workerConnection, concurrency, ...(prefix ? { prefix } : {}) },
    );
    worker.on('error', (err) => log.warn({ err: err }, 'worker error'));

    if (opts.extractor) await reconciler.requeueUnconfigured();
    await reconciler.safeReconcile();
    scheduleTick();
    log.info(
      {
        concurrency,
        provider: opts.extractor?.provider ?? null,
        model: opts.extractor?.model ?? null,
        configured: opts.extractor !== undefined,
      },
      'worker started',
    );
  }

  // BullMQ connects in the background, and closing it mid-connect is an unhandled rejection inside BullMQ.
  async function bullmqStartupSettled(): Promise<void> {
    const startup = Promise.allSettled([queue.waitUntilReady(), worker?.waitUntilReady()]);
    const gaveUp = new Promise((resolve) => setTimeout(resolve, STARTUP_WAIT_MS).unref());
    await Promise.race([startup, gaveUp]);
  }

  async function disconnect(): Promise<void> {
    await queue.close().catch(() => undefined);
    workerConnection.disconnect();
    queueConnection.disconnect();
  }

  async function stop(): Promise<void> {
    stopped = true;
    if (tickTimer) clearTimeout(tickTimer);
    await bullmqStartupSettled();
    // Stop taking jobs, then ask running ones to give their versions back.
    const closing = worker?.close();
    processor.abortAll('shutdown');
    await processor.waitIdle(STOP_WAIT_MS);
    if (closing) {
      await Promise.race([closing, new Promise((r) => setTimeout(r, 2_000).unref())]);
      await worker?.close(true).catch(() => undefined);
    }
    await tickRunning;
    await disconnect();
  }

  async function crash(): Promise<void> {
    stopped = true;
    if (tickTimer) clearTimeout(tickTimer);
    await bullmqStartupSettled();
    processor.abortAll('crashed');
    await worker?.close(true).catch(() => undefined);
    await disconnect();
  }

  return {
    start,
    stop,
    crash,
    processVersion: (versionId, attempt) => processor.processVersion(versionId, attempt),
    reconcileOnce: () => reconciler.reconcileOnce(),
  };
}
