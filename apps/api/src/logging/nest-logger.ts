import type { LoggerService } from '@nestjs/common';
import type { AppLogger } from './app-logger.js';

type Level = 'info' | 'warn' | 'error' | 'debug' | 'trace' | 'fatal';

/** Nest framework lines (routes mapped, module init, ...) as pino JSON lines. */
export class NestPinoLogger implements LoggerService {
  constructor(private readonly logs: AppLogger) {}

  log(message: unknown, ...params: unknown[]): void {
    this.write('info', message, params);
  }
  warn(message: unknown, ...params: unknown[]): void {
    this.write('warn', message, params);
  }
  error(message: unknown, ...params: unknown[]): void {
    this.write('error', message, params);
  }
  debug(message: unknown, ...params: unknown[]): void {
    this.write('debug', message, params);
  }
  verbose(message: unknown, ...params: unknown[]): void {
    this.write('trace', message, params);
  }
  fatal(message: unknown, ...params: unknown[]): void {
    this.write('fatal', message, params);
  }

  private write(level: Level, message: unknown, params: unknown[]): void {
    const strings = params.filter((p): p is string => typeof p === 'string');
    // Nest passes a stack string (before the context) on errors; detect it by shape.
    const stack = level === 'error' ? strings.find((s) => s.includes('\n    at ')) : undefined;
    const context = strings.toReversed().find((s) => s !== stack);
    const fields: Record<string, unknown> = {};
    if (context !== undefined) fields.context = context;
    if (stack !== undefined) fields.stack = stack;
    if (message instanceof Error) {
      fields.err = message;
      this.logs.current[level](fields, message.message);
      return;
    }
    this.logs.current[level](fields, typeof message === 'string' ? message : safeStringify(message));
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}
