import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './all-exceptions.filter.js';
import { CONFIG, loadConfig } from './config.js';
import { AppLogger, ROOT_LOGGER, createRootLogger } from '../logging/app-logger.js';
import { ErrorStats } from './error-stats.js';

@Global()
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      useFactory: () => {
        const config = loadConfig();
        return {
          throttlers: [{ limit: config.throttleLimit, ttl: config.throttleTtlMs }],
          skipIf: () => !config.throttleEnabled,
        };
      },
    }),
  ],
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig() },
    { provide: ROOT_LOGGER, useFactory: () => createRootLogger() },
    AppLogger,
    ErrorStats,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
  exports: [ThrottlerModule, CONFIG, ErrorStats, ROOT_LOGGER, AppLogger],
})
export class CommonModule {}
