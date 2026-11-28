import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import { CONFIG } from './common/config.js';
import type { AppConfig } from './common/config.js';
import { AppLogger } from './logging/app-logger.js';
import { NestPinoLogger } from './logging/nest-logger.js';
import { requestLoggingMiddleware } from './common/request-logging.js';
import { REQUEST_ID_HEADER, requestIdMiddleware } from './common/request-id.js';

/** Everything main.ts and the tests both need on top of the Nest module graph. */
export function configureApp(app: INestApplication): void {
  const config = app.get<AppConfig>(CONFIG);
  // Before init, so it runs ahead of the body parser and every error has an id.
  app.use(requestIdMiddleware);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  const logs = app.get(AppLogger);
  app.useLogger(new NestPinoLogger(logs));
  app.use(requestLoggingMiddleware(logs.root));
  app.enableCors({ origin: config.webOrigin, exposedHeaders: [REQUEST_ID_HEADER] });
  app.enableShutdownHooks();
}
