import { MAX_ATTEMPTS } from '@lomi/core';
import { sweepExpiredLeases } from '@lomi/db';
import type { PrismaClient } from '@lomi/db';
import { writeFile } from 'node:fs/promises';
import { DEFAULT_HEARTBEAT_FILE, DEFAULT_RECONCILE_BATCH_SIZE } from './config.js';
import type { Logger } from './config.js';
import { requeueNotConfigured } from './fail.js';

interface QueuedRow {
  id: string;
  attempt: number;
  // Text, not Date: created_at has microseconds and a JS Date would truncate the cursor.
  createdAt: string;
}

export interface ReconcilerDeps {
  prisma: PrismaClient;
  log: Logger;
  enqueue: (versionId: string, attempt: number, delayMs?: number) => Promise<void>;
  batchSize?: number;
  heartbeatFile?: string;
}

/**
 * Postgres is the truth, Redis only wakes workers up. One pass: expire leases, then
 * add a job for every queued row. Adding the same job id twice is a no-op in BullMQ,
 * so a flushed Redis heals itself within one pass.
 */
export function createReconciler(deps: ReconcilerDeps) {
  const { prisma, log, enqueue } = deps;
  const batchSize = deps.batchSize ?? DEFAULT_RECONCILE_BATCH_SIZE;
  const heartbeatFile = deps.heartbeatFile ?? DEFAULT_HEARTBEAT_FILE;

  async function reconcileOnce(): Promise<void> {
    const swept = await sweepExpiredLeases(prisma);
    for (const s of swept) {
      log.warn(
        {
          documentId: s.documentId,
          versionId: s.id,
          attempt: s.attempt,
          fromStatus: s.fromStatus,
          toStatus: s.status,
          code: s.status === 'failed' ? 'attempts_exhausted' : 'lease_expired',
        },
        'status changed',
      );
    }

    await enqueueQueuedRows();
  }

  /** Oldest first, one page at a time; enqueueing leaves the status alone, so the keyset moves the page on. */
  async function enqueueQueuedRows(): Promise<void> {
    let cursor: { createdAt: string; id: string } | null = null;
    for (;;) {
      const page: QueuedRow[] = cursor
        ? await prisma.$queryRaw<QueuedRow[]>`
            SELECT id::text AS id, attempt, created_at::text AS "createdAt" FROM document_versions
            WHERE status = 'queued' AND attempt < attempt_limit
              AND (created_at, id) > (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)
            ORDER BY created_at, id LIMIT ${batchSize}
          `
        : await prisma.$queryRaw<QueuedRow[]>`
            SELECT id::text AS id, attempt, created_at::text AS "createdAt" FROM document_versions
            WHERE status = 'queued' AND attempt < attempt_limit
            ORDER BY created_at, id LIMIT ${batchSize}
          `;
      await Promise.all(page.map((row) => enqueue(row.id, row.attempt)));
      const last = page[page.length - 1];
      if (!last || page.length < batchSize) return;
      cursor = { createdAt: last.createdAt, id: last.id };
    }
  }

  // Touched only after a whole successful pass, so a stuck or failing loop lets the file go stale.
  async function touchHeartbeat(): Promise<void> {
    try {
      await writeFile(heartbeatFile, String(Date.now()));
    } catch (err) {
      log.warn({ err: err }, 'heartbeat file not written');
    }
  }

  /** Never throws: a failed pass is logged and the next tick tries again. */
  async function safeReconcile(): Promise<void> {
    try {
      await reconcileOnce();
      await touchHeartbeat();
    } catch (err) {
      log.error({ err: err }, 'reconcile failed');
    }
  }

  /** Boot step for a valid LLM configuration: retry versions that failed for lack of it. */
  async function requeueUnconfigured(): Promise<void> {
    try {
      const rows = await requeueNotConfigured(prisma, MAX_ATTEMPTS);
      for (const r of rows) {
        log.info(
          { versionId: r.id, attempt: r.attempt, fromStatus: 'failed', toStatus: 'queued', code: 'llm_not_configured' },
          'status changed',
        );
      }
    } catch (err) {
      log.error({ err: err }, 'requeue of llm_not_configured versions failed');
    }
  }

  return { reconcileOnce, safeReconcile, requeueUnconfigured };
}
