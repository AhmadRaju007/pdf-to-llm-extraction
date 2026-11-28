import { createPrismaClient } from '@lomi/db';
import { createLogger } from '@lomi/logger';
import { readWorkerEnv } from './config.js';
import { createExtractorFromEnv } from './llm.js';
import { createWorkerRuntime } from './runtime.js';

const log = createLogger({ name: 'worker', env: process.env });

async function main(): Promise<void> {
  const env = readWorkerEnv(process.env);
  const prisma = createPrismaClient(env.databaseUrl);

  // A missing API key or model is not a boot failure: jobs fail with llm_not_configured instead.
  const made = createExtractorFromEnv(process.env);
  if (!made.ok) log.warn({ code: made.error.code, message: made.error.message }, 'LLM is not configured');

  const runtime = createWorkerRuntime({
    prisma,
    log,
    redisUrl: env.redisUrl,
    ...(env.prefix ? { prefix: env.prefix } : {}),
    concurrency: env.concurrency,
    reconcileBatchSize: env.reconcileBatchSize,
    maxDocumentChars: env.maxDocumentChars,
    heartbeatFile: env.heartbeatFile,
    ...(made.ok ? { extractor: made.extractor } : { extractorError: made.error }),
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info({ signal }, 'shutting down');
    runtime
      .stop()
      .then(() => prisma.$disconnect())
      .then(
        () => {
          log.info('worker stopped');
          process.exit(0);
        },
        (err: unknown) => {
          log.error({ err: err }, 'shutdown failed');
          process.exit(1);
        },
      );
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  await runtime.start();
}

main().catch((err: unknown) => {
  log.error({ err: err }, 'worker failed to start');
  process.exit(1);
});
