import type { Logger } from '@lomi/logger';
import type { NextFunction, Request, Response } from 'express';
import { runWithRequest } from '../logging/app-logger.js';
import { requestIdOf } from './request-id.js';

/**
 * Must run after requestIdMiddleware. Opens the request's logging context (so every
 * line written while handling it carries `requestId`) and writes one access line
 * when the response completes. Never logs headers, bodies, query strings or files.
 */
export function requestLoggingMiddleware(root: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const started = process.hrtime.bigint();
    const requestId = requestIdOf(req);
    const log = root.child({ requestId });
    let logged = false;
    const done = (): void => {
      if (logged) return;
      logged = true;
      const route: unknown = req.route && typeof req.route === 'object' ? (req.route as { path?: unknown }).path : undefined;
      const completed = res.writableFinished;
      log.info(
        {
          method: req.method,
          path: typeof route === 'string' ? `${req.baseUrl}${route}` : req.path,
          // On an abort the status is still the default, so it says nothing.
          ...(completed ? { statusCode: res.statusCode } : { aborted: true }),
          durationMs: Math.round(Number(process.hrtime.bigint() - started) / 1e4) / 100,
        },
        completed ? 'request completed' : 'request aborted',
      );
    };
    res.on('finish', done);
    res.on('close', done);
    runWithRequest(requestId, log, next);
  };
}
