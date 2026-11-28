import { err } from '@lomi/core';
import type { ErrorCode, Result } from '@lomi/core';
import { Prisma } from '@lomi/db';
import { Logger } from '@nestjs/common';

const logger = new Logger('Database');

const CONNECTION_CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028']);
const CONNECTION_MESSAGE =
  /ECONNREFUSED|ECONNRESET|ETIMEDOUT|Can't reach database server|Connection terminated|terminating connection|server closed the connection|Timed out fetching a new connection/i;

export interface PrismaErrorContext {
  /** What a unique violation (P2002) means on this call. Default: internal_error. */
  P2002?: ErrorCode;
  /** What a missing record (P2025) means on this call. Default: internal_error. */
  P2025?: ErrorCode;
  /** What a foreign key violation (P2003) means on this call. Default: internal_error. */
  P2003?: ErrorCode;
}

/**
 * Maps anything caught around a Prisma call to a failed Result. Unrecognised
 * errors are logged in full and answered with internal_error, so nothing raw
 * reaches the client.
 */
export function mapPrismaError(e: unknown, context: PrismaErrorContext = {}): Result<never> {
  if (e instanceof Prisma.PrismaClientInitializationError) {
    logger.warn(`database unavailable: ${e.errorCode ?? ''} ${firstLine(e.message)}`);
    return err('database_unavailable');
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (CONNECTION_CODES.has(e.code)) {
      logger.warn(`database unavailable: ${e.code} ${firstLine(e.message)}`);
      return err('database_unavailable');
    }
    if (e.code === 'P2002' || e.code === 'P2025' || e.code === 'P2003') {
      const mapped = context[e.code];
      if (mapped) return err(mapped);
    }
  }
  if (e instanceof Error && CONNECTION_MESSAGE.test(e.message)) {
    logger.warn(`database unavailable: ${firstLine(e.message)}`);
    return err('database_unavailable');
  }
  logger.error('unexpected database error', e instanceof Error ? e.stack : String(e));
  return err('internal_error');
}

function firstLine(s: string): string {
  return s.trim().split('\n').pop()?.trim() ?? s;
}
