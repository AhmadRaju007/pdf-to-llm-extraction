import type { PrismaClient } from '@lomi/db';
import type { Logger } from './config.js';

export interface HeartbeatOptions {
  prisma: PrismaClient;
  versionId: string;
  attempt: number;
  leaseSeconds: number;
  intervalMs: number;
  /** The job's child logger: it already carries documentId, versionId, attempt and runId. */
  log: Logger;
  /** Called once when a heartbeat updates 0 rows: this worker no longer owns the version. */
  onLost: () => void;
}

/** Extends the lease every interval. Returns a function that stops it. */
export function startHeartbeat(opts: HeartbeatOptions): () => void {
  const { prisma, versionId, attempt, leaseSeconds, intervalMs, log, onLost } = opts;
  let stopped = false;
  let busy = false;

  const tick = async (): Promise<void> => {
    if (stopped || busy) return;
    busy = true;
    try {
      // Heartbeat: push the lease 30s ahead, only while this attempt still owns the row.
      const updated = await prisma.$executeRaw`
        UPDATE document_versions
        SET lease_expires_at = now() + make_interval(secs => ${leaseSeconds}::double precision),
            updated_at = now()
        WHERE id = ${versionId}::uuid AND status = 'extracting' AND attempt = ${attempt}
      `;
      if (updated === 0 && !stopped) {
        stopped = true;
        clearInterval(timer);
        onLost();
      }
    } catch (err) {
      // A database hiccup is not a lost lease; the next tick tries again.
      log.warn({ err: err }, 'heartbeat failed');
    } finally {
      busy = false;
    }
  };

  const timer = setInterval(() => void tick(), intervalMs);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
