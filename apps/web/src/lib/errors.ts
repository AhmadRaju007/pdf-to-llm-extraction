import { ERROR_CODES, ERROR_MESSAGES } from '@lomi/core';
import type { ErrorCode } from '@lomi/core';
import { ApiError } from './api';

const GENERIC_ERROR = 'Something went wrong. Try again.';

/** One plain-words message per API error code (exhaustive, from the shared contract). */
export const ERROR_TEXT: Record<ErrorCode, string> = ERROR_MESSAGES;

export function isErrorCode(code: string | null | undefined): code is ErrorCode {
  return typeof code === 'string' && (ERROR_CODES as readonly string[]).includes(code);
}

/** Message for a bare error code, or null when the code is unknown. */
export function messageForCode(code: string | null | undefined): string | null {
  return isErrorCode(code) ? ERROR_TEXT[code] : null;
}

/**
 * Human message for any thrown value. Network failures keep their own
 * "Cannot reach the API" text; otherwise the server's message wins (it is more
 * specific than the shared per-code text), falling back to the per-code text.
 */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0 || error.code === 'NETWORK_ERROR' || error.code === 'INVALID_RESPONSE') {
      return error.message;
    }
    return error.message.trim() ? error.message : (messageForCode(error.code) ?? GENERIC_ERROR);
  }
  return error instanceof Error ? error.message : GENERIC_ERROR;
}

/** The server's own message, verbatim (used in toasts). */
export function serverMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}
