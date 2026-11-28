import { createPrismaClient } from '@lomi/db';
import type { PrismaClient } from '@lomi/db';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { CONFIG } from '../common/config.js';
import type { AppConfig } from '../common/config.js';
import { AppLogger } from '../logging/app-logger.js';

/** Interactive transactions wait for a pooled connection and for row locks; give bursts room. */
export const TX_OPTIONS = { maxWait: 15_000, timeout: 20_000 } as const;

@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly client: PrismaClient;

  constructor(
    @Inject(CONFIG) config: AppConfig,
    @Inject(AppLogger) private readonly logs: AppLogger,
  ) {
    this.client = createPrismaClient(config.databaseUrl);
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.client.$disconnect();
    } catch (e) {
      this.logs.current.warn({ err: e }, 'database disconnect failed');
    }
  }
}
