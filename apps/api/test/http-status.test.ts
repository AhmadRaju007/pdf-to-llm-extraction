import { ERROR_CODES } from '@lomi/core';
import type { ErrorCode } from '@lomi/core';
import { expect, it } from 'vitest';
import { HTTP_STATUS, errorBody } from '../src/common/http.js';

it('has an HTTP status for every error code', () => {
  for (const code of ERROR_CODES) {
    expect(HTTP_STATUS[code]).toBeGreaterThanOrEqual(400);
  }
  expect(Object.keys(HTTP_STATUS).toSorted()).toEqual([...ERROR_CODES].toSorted());
});

it('rejects an incomplete status map at compile time', () => {
  // @ts-expect-error a map that misses error codes must not satisfy Record<ErrorCode, number>
  const incomplete = { validation_failed: 400 } satisfies Record<ErrorCode, number>;
  expect(Object.keys(incomplete)).toHaveLength(1);
});

it('uses the settled statuses for the codes API routes produce', () => {
  expect({
    400: ['validation_failed', 'invalid_file', 'correction_value_required'].map((c) => HTTP_STATUS[c as ErrorCode]),
    404: ['document_not_found', 'version_not_found', 'value_not_found', 'route_not_found'].map(
      (c) => HTTP_STATUS[c as ErrorCode],
    ),
    409: ['version_not_current', 'version_not_extracted', 'retry_not_allowed'].map((c) => HTTP_STATUS[c as ErrorCode]),
  }).toEqual({
    400: [400, 400, 400],
    404: [404, 404, 404, 404],
    409: [409, 409, 409],
  });
  expect(HTTP_STATUS.file_too_large).toBe(413);
  expect(HTTP_STATUS.correction_value_invalid).toBe(422);
  expect(HTTP_STATUS.database_unavailable).toBe(503);
  expect(HTTP_STATUS.internal_error).toBe(500);
});

it('builds the error envelope', () => {
  expect(errorBody('document_not_found', 'gone')).toEqual({
    success: false,
    data: null,
    message: 'gone',
    code: 'document_not_found',
  });
});
