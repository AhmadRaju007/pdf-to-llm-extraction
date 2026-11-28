import { err } from '@lomi/core';
import type { ErrorCode, Result } from '@lomi/core';
import { Prisma } from '@lomi/db';

// The exception behind a failed Result, kept off the Result itself so it never reaches the
// client. respond() (or the sweep) logs it once, with the code, when the Result is used.
const causes = new WeakMap<object, unknown>();

export function causeOf(error: object): unknown {
  return causes.get(error);
}

function fail(code: ErrorCode, cause: unknown): Result<never> {
  const result = err(code);
  if (!result.ok) causes.set(result.error, sanitise(cause));
  return result;
}

/**
 * Prisma messages can embed the failed call's arguments (file bytes included), so only the
 * last line (the actual database message) is kept for Prisma errors.
 */
function sanitise(cause: unknown): unknown {
  if (!(cause instanceof Error) || !cause.name.startsWith('PrismaClient')) return cause;
  const safe = new Error(cause.message.trim().split('\n').pop()?.trim() ?? cause.name);
  safe.name = cause.name;
  // The original frames only: its first lines are the message, which can hold query text.
  const frames = (cause.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l));
  safe.stack = [`${safe.name}: ${safe.message}`, ...frames].join('\n');
  const code = (cause as { code?: unknown; errorCode?: unknown }).code ?? (cause as { errorCode?: unknown }).errorCode;
  if (typeof code === 'string') Object.assign(safe, { code });
  return safe;
}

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
 * errors keep their exception (see causeOf) and are answered with internal_error, so nothing raw
 * reaches the client.
 */
export function mapPrismaError(e: unknown, context: PrismaErrorContext = {}): Result<never> {
  if (e instanceof Prisma.PrismaClientInitializationError) {
    return fail('database_unavailable', e);
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (CONNECTION_CODES.has(e.code)) {
      return fail('database_unavailable', e);
    }
    if (e.code === 'P2002' || e.code === 'P2025' || e.code === 'P2003') {
      const mapped = context[e.code];
      if (mapped) return err(mapped);
    }
  }
  if (e instanceof Error && CONNECTION_MESSAGE.test(e.message)) {
    return fail('database_unavailable', e);
  }
  return fail('internal_error', e);
}
