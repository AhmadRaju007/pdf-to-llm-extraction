import { Module } from '@nestjs/common';
import { CommonModule } from './common/common.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { QueueModule } from './queue/queue.module.js';
import { SweepModule } from './sweep/sweep.module.js';
import { ValuesModule } from './values/values.module.js';

@Module({
  imports: [
    CommonModule,
    PrismaModule,
    QueueModule,
    DocumentsModule,
    ValuesModule,
    HealthModule,
    SweepModule,
  ],
})
export class AppModule {}
