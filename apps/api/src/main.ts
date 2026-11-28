import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.js';
import { AppLogger, createRootLogger } from './logging/app-logger.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  configureApp(app);
  const port = Number(process.env.PORT) || 3001;
  await app.listen(port, '0.0.0.0');
  app.get(AppLogger).root.info({ port }, 'API listening');
}

bootstrap().catch((e: unknown) => {
  // The app may not exist yet, so this uses its own root logger.
  createRootLogger().fatal({ err: e }, 'API failed to start');
  process.exit(1);
});
