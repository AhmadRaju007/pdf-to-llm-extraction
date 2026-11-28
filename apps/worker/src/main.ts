import { createPrismaClient } from '@lomi/db';
import { consoleLogger, errorFields, readWorkerEnv } from './config.js';
import { createExtractorFromEnv } from './llm.js';
import { createWorkerRuntime } from './runtime.js';

async function main(): Promise<void> {
  const env = readWorkerEnv(process.env);
  const prisma = createPrismaClient(env.databaseUrl);

  // A missing API key or model is not a boot failure: jobs fail with llm_not_configured instead.
  const made = createExtractorFromEnv(process.env);
  if (!made.ok) consoleLogger('warn', 'LLM is not configured', { message: made.error.message });

  const runtime = createWorkerRuntime({
    prisma,
    redisUrl: env.redisUrl,
    ...(env.prefix ? { prefix: env.prefix } : {}),
    concurrency: env.concurrency,
    ...(made.ok ? { extractor: made.extractor } : { extractorError: made.error }),
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    consoleLogger('info', 'shutting down', { signal });
    runtime
      .stop()
      .then(() => prisma.$disconnect())
      .then(
        () => process.exit(0),
        (err: unknown) => {
          consoleLogger('error', 'shutdown failed', errorFields(err));
          process.exit(1);
        },
      );
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  await runtime.start();
}

main().catch((err: unknown) => {
  consoleLogger('error', 'worker failed to start', errorFields(err));
  process.exit(1);
});
