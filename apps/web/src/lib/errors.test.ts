import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { describeError, ERROR_TEXT } from './errors';

describe('describeError', () => {
  it("keeps the server's message for a known code", () => {
    const message = 'Version 9 does not exist. Pick one of its versions (1 to 3).';
    expect(describeError(new ApiError({ message: message, code: 'version_not_found', status: 404 }))).toBe(message);
  });

  it('falls back to the per-code text when the server message is empty', () => {
    expect(describeError(new ApiError({ message: '', code: 'version_not_found', status: 404 }))).toBe(ERROR_TEXT.version_not_found);
  });

  it('falls back to the generic text for an unknown code with no message', () => {
    expect(describeError(new ApiError({ message: '', code: 'WHAT', status: 500 }))).toBe('Something went wrong. Try again.');
  });

  it('keeps network error messages', () => {
    expect(describeError(new ApiError({ message: 'Cannot reach the API', code: 'NETWORK_ERROR', status: 0 }))).toBe('Cannot reach the API');
  });
});
