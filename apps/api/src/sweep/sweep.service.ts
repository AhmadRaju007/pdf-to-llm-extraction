import { ok } from '@lomi/core';
import type { Result } from '@lomi/core';
import { sweepExpiredLeases } from '@lomi/db';
import { Inject, Injectable } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { CONFIG } from '../common/config.js';
import type { AppConfig } from '../common/config.js';
import { causeOf, mapPrismaError } from '../common/prisma-error.js';
import { AppLogger } from '../logging/app-logger.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QueueService } from '../queue/queue.service.js';

export interface SweepSummary {
  requeued: number;
  failed: number;
}

/**
 * API-side lease sweep, so a dead worker never leaves a document stuck in
 * `extracting`. Runs once at bootstrap and then every SWEEP_INTERVAL_MS.
 */
@Injectable()
export class SweepService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(QueueService) private readonly queue: QueueService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(AppLogger) private readonly logs: AppLogger,
  ) {}

  onApplicationBootstrap(): void {
    void this.runOnce();
    this.timer = setInterval(() => void this.runOnce(), this.config.sweepIntervalMs);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** One sweep. Never throws. A run that overlaps a running one is skipped. */
  async runOnce(): Promise<Result<SweepSummary>> {
    if (this.running) return ok({ requeued: 0, failed: 0 });
    this.running = true;
    try {
      const swept = await sweepExpiredLeases(this.prisma.client);
      const queued = swept.filter((s) => s.status === 'queued');
      for (const s of swept) {
        this.logs.current.warn(
          {
            documentId: s.documentId,
            versionId: s.id,
            attempt: s.attempt,
            fromStatus: s.fromStatus,
            toStatus: s.status,
            code: s.status === 'queued' ? 'lease_expired' : 'attempts_exhausted',
          },
          'status changed',
        );
      }
      await Promise.all(queued.map((s) => this.queue.enqueue(s.id, s.attempt)));
      return ok({ requeued: queued.length, failed: swept.length - queued.length });
    } catch (e) {
      const failed = mapPrismaError(e);
      if (!failed.ok) this.logs.current.warn({ err: causeOf(failed.error), code: failed.error.code }, 'lease sweep failed');
      return failed;
    } finally {
      this.running = false;
    }
  }
}
