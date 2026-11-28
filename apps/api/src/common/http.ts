import type { ErrorCode, ErrorEnvelope, Result, SuccessEnvelope } from '@lomi/core';
import type { Response } from 'express';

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
  // worker / LLM codes: never produced by API routes
  parse_failed: 500,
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

export function errorBody(code: ErrorCode, message: string): ErrorEnvelope {
  return { success: false, data: null, message, code };
}

/** Turns a service Result into the response envelope and sets the status. */
export function respond<T>(
  res: Response,
  result: Result<T>,
  successStatus = 200,
): SuccessEnvelope<T> | ErrorEnvelope {
  if (result.ok) {
    res.status(successStatus);
    return { success: true, data: result.data };
  }
  res.status(HTTP_STATUS[result.error.code]);
  return errorBody(result.error.code, result.error.message);
}
