import type { ErrorCode, ErrorEnvelope, Result, SuccessEnvelope } from '@lomi/core';
import type { Response } from 'express';
import { currentLog, logCodedError } from '../logging/app-logger.js';
import { causeOf } from './prisma-error.js';
import { REQUEST_ID_HEADER } from './request-id.js';

/**
 * The only place where error codes become HTTP statuses. `satisfies` makes the
 * map exhaustive: a new ErrorCode without a status fails typecheck.
 */
export const HTTP_STATUS = {
  validation_failed: 400,
  invalid_file: 400,
  file_too_large: 413,
  document_not_found: 404,
  version_not_found: 404,
  value_not_found: 404,
  version_not_current: 409,
  version_not_extracted: 409,
  retry_not_allowed: 409,
  correction_value_required: 400,
  correction_value_invalid: 422,
  database_unavailable: 503,
  internal_error: 500,
  rate_limited: 429,
  // worker / LLM codes: never produced by API routes
  parse_failed: 500,
  document_too_long: 500,
  llm_not_configured: 503,
  llm_transient: 503,
  llm_permanent: 500,
  llm_timeout: 503,
  llm_refusal: 500,
  llm_truncated: 500,
  llm_invalid_output: 500,
  attempts_exhausted: 500,
  job_deadline_exceeded: 503,
  lease_expired: 503,
  worker_shutdown: 503,
  version_superseded: 409,
  route_not_found: 404,
} satisfies Record<ErrorCode, number>;

/** The wire error body; `requestId` is always set on real responses. */
export type ErrorBody = ErrorEnvelope;

export function errorBody(code: ErrorCode, message: string, requestId?: string): ErrorBody {
  const body: ErrorBody = { success: false, data: null, message, code };
  if (requestId !== undefined) body.requestId = requestId;
  return body;
}

/** Turns a service Result into the response envelope and sets the status. */
export function respond<T>(
  res: Response,
  result: Result<T>,
  successStatus = 200,
): SuccessEnvelope<T> | ErrorBody {
  if (result.ok) {
    res.status(successStatus);
    return { success: true, data: result.data };
  }
  const statusCode = HTTP_STATUS[result.error.code];
  res.status(statusCode);
  const cause = causeOf(result.error);
  const log = currentLog();
  if (log) logCodedError(log, { code: result.error.code, statusCode, ...(cause === undefined ? {} : { err: cause }) });
  const header = res.getHeader(REQUEST_ID_HEADER);
  return errorBody(result.error.code, result.error.message, typeof header === 'string' ? header : undefined);
}
