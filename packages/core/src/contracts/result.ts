import { ERROR_MESSAGES } from './errors.js';
import type { ErrorCode } from './errors.js';

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; details?: unknown } };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function err<T = never>(code: ErrorCode, message?: string, details?: unknown): Result<T> {
  const error: { code: ErrorCode; message: string; details?: unknown } = {
    code,
    message: message ?? ERROR_MESSAGES[code],
  };
  if (details !== undefined) error.details = details;
  return { ok: false, error };
}
