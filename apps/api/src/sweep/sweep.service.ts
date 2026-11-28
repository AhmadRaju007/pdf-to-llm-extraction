import { ok } from '@lomi/core';
import type { Result } from '@lomi/core';
import { sweepExpiredLeases } from '@lomi/db';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { CONFIG } from '../common/config.js';
import type { AppConfig } from '../common/config.js';
import { mapPrismaError } from '../common/prisma-error.js';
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
  private readonly logger = new Logger('Sweep');
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(QueueService) private readonly queue: QueueService,
    @Inject(CONFIG) private readonly config: AppConfig,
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
      await Promise.all(queued.map((s) => this.queue.enqueue(s.id, s.attempt)));
      if (swept.length > 0) {
        this.logger.log(`swept ${swept.length} expired lease(s): ${queued.length} requeued`);
      }
      return ok({ requeued: queued.length, failed: swept.length - queued.length });
    } catch (e) {
      return mapPrismaError(e);
    } finally {
      this.running = false;
    }
  }
}
