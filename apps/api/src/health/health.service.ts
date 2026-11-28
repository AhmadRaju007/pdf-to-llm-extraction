import { ok } from '@lomi/core';
import type { Result } from '@lomi/core';
import { Inject, Injectable } from '@nestjs/common';
import { mapPrismaError } from '../common/prisma-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QueueService } from '../queue/queue.service.js';

export interface HealthStatus {
  database: 'ok';
  redis: 'ok' | 'down';
}

@Injectable()
export class HealthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(QueueService) private readonly queue: QueueService,
  ) {}

  async check(): Promise<Result<HealthStatus>> {
    try {
      await this.prisma.client.$queryRaw`SELECT 1`;
    } catch (e) {
      return mapPrismaError(e);
    }
    return ok({ database: 'ok', redis: await this.queue.redisStatus() });
  }
}
