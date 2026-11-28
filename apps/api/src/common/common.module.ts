import { Global, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AllExceptionsFilter } from './all-exceptions.filter.js';
import { CONFIG, loadConfig } from './config.js';
import { ErrorStats } from './error-stats.js';

@Global()
@Module({
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig() },
    ErrorStats,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
  exports: [CONFIG, ErrorStats],
})
export class CommonModule {}
