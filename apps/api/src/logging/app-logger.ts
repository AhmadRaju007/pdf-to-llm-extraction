import { AsyncLocalStorage } from 'node:async_hooks';
import { createLogger } from '@lomi/logger';
import type { Logger } from '@lomi/logger';
import { Inject, Injectable } from '@nestjs/common';

/** DI token of the one root pino logger. Tests override it to capture lines. */
export const ROOT_LOGGER = Symbol('ROOT_LOGGER');

export function createRootLogger(env: Record<string, string | undefined> = process.env): Logger {
  return createLogger({ name: 'api', env });
}

interface RequestStore {
  requestId: string;
  log: Logger;
}

const storage = new AsyncLocalStorage<RequestStore>();

/** Runs `fn` with `log` (a child stamped with `requestId`) as the logger of everything it starts. */
export function runWithRequest<T>(requestId: string, log: Logger, fn: () => T): T {
  return storage.run({ requestId, log }, fn);
}

let fallback: Logger | undefined;

/** The logger used by code that runs outside a request context (see `AppLogger`). */
export function setFallbackLogger(log: Logger): void {
  fallback = log;
}

/** The request's logger, else the root logger, else undefined (before the app is built). */
export function currentLog(): Logger | undefined {
  return storage.getStore()?.log ?? fallback;
}

/** The logger of the request being handled, or undefined outside a request. */
export function requestLog(): Logger | undefined {
  return storage.getStore()?.log;
}

/** Inject this: `current` is the request's logger inside a request and the root logger elsewhere. */
@Injectable()
export class AppLogger {
  constructor(@Inject(ROOT_LOGGER) readonly root: Logger) {
    setFallbackLogger(root);
  }

  get current(): Logger {
    return requestLog() ?? this.root;
  }
}

export interface CodedErrorLine {
  code: string;
  statusCode: number;
  err?: unknown;
}

/** One line per coded error response: warn for 4xx, error for 5xx. */
export function logCodedError(log: Logger, line: CodedErrorLine): void {
  const fields = {
    code: line.code,
    statusCode: line.statusCode,
    ...(line.err === undefined ? {} : { err: line.err }),
  };
  if (line.statusCode >= 500) log.error(fields, 'request failed');
  else log.warn(fields, 'request failed');
}
