import { MAX_ATTEMPTS } from '@lomi/core';
import { sweepExpiredLeases } from '@lomi/db';
import type { PrismaClient } from '@lomi/db';
import type { Logger } from './config.js';
import { requeueNotConfigured } from './fail.js';

export interface ReconcilerDeps {
  prisma: PrismaClient;
  log: Logger;
  enqueue: (versionId: string, attempt: number, delayMs?: number) => Promise<void>;
}

/**
 * Postgres is the truth, Redis only wakes workers up. One pass: expire leases, then
 * add a job for every queued row. Adding the same job id twice is a no-op in BullMQ,
 * so a flushed Redis heals itself within one pass.
 */
export function createReconciler(deps: ReconcilerDeps) {
  const { prisma, log, enqueue } = deps;

  async function reconcileOnce(): Promise<void> {
    const swept = await sweepExpiredLeases(prisma);
    for (const s of swept) {
      log.warn(
        {
          documentId: s.documentId,
          versionId: s.id,
          attempt: s.attempt,
          fromStatus: 'extracting',
          toStatus: s.status,
          code: s.status === 'failed' ? 'attempts_exhausted' : 'lease_expired',
        },
        'status changed',
      );
    }

    // Every queued row that still has attempts left.
    const queued = await prisma.$queryRaw<{ id: string; attempt: number }[]>`
      SELECT id::text AS id, attempt FROM document_versions
      WHERE status = 'queued' AND attempt < attempt_limit
    `;
    await Promise.all(queued.map((row) => enqueue(row.id, row.attempt)));
  }

  /** Never throws: a failed pass is logged and the next tick tries again. */
  async function safeReconcile(): Promise<void> {
    try {
      await reconcileOnce();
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
