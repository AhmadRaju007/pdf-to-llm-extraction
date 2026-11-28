import { describe, expect, it } from 'vitest';
import {
  ERROR_CODES,
  ERROR_MESSAGES,
  EXTRACTION_JOB_OPTIONS,
  createDocumentBody,
  err,
  errorEnvelope,
  extractionJobId,
  ok,
  parseReviewBody,
  successEnvelope,
  versionQuery,
} from '../src/index.js';
import { z } from 'zod';

describe('errors', () => {
  it('every code has a distinct non-empty message', () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
    expect(Object.keys(ERROR_MESSAGES).toSorted()).toEqual([...ERROR_CODES].toSorted());
    for (const c of ERROR_CODES) expect(ERROR_MESSAGES[c].length).toBeGreaterThan(10);
    expect(new Set(Object.values(ERROR_MESSAGES)).size).toBe(ERROR_CODES.length);
  });
  it('ok / err', () => {
    expect(ok(1)).toEqual({ ok: true, data: 1 });
    expect(err('version_not_current')).toEqual({
      ok: false,
      error: { code: 'version_not_current', message: ERROR_MESSAGES.version_not_current },
    });
    expect(err('internal_error', 'm', { a: 1 })).toEqual({
      ok: false,
      error: { code: 'internal_error', message: 'm', details: { a: 1 } },
    });
  });
});

describe('schemas', () => {
  it('parseReviewBody', () => {
    expect(parseReviewBody({ decision: 'approved' })).toEqual({ ok: true, data: { decision: 'approved' } });
    for (const b of [{ decision: 'corrected' }, { decision: 'corrected', correctedValue: '   ' }]) {
      const r = parseReviewBody(b);
      expect(r.ok === false && r.error.code).toBe('correction_value_required');
    }
    expect(parseReviewBody({ decision: 'corrected', correctedValue: '5' }).ok).toBe(true);
    const bad = parseReviewBody({ decision: 'maybe' });
    expect(bad.ok === false && bad.error.code).toBe('validation_failed');
    const long = parseReviewBody({ decision: 'approved', note: 'x'.repeat(2001) });
    expect(long.ok === false && long.error.code).toBe('validation_failed');
    expect(parseReviewBody(null).ok).toBe(false);
  });
  it('createDocumentBody and versionQuery', () => {
    expect(createDocumentBody.safeParse({ type: 'lease' }).success).toBe(true);
    expect(createDocumentBody.safeParse({ type: 'memo' }).success).toBe(false);
    expect(createDocumentBody.safeParse({ type: 'lease', title: 'x'.repeat(201) }).success).toBe(false);
    expect(versionQuery.parse({ version: '3' })).toEqual({ version: 3 });
    expect(versionQuery.parse({})).toEqual({});
    expect(versionQuery.safeParse({ version: '0' }).success).toBe(false);
    expect(versionQuery.safeParse({ version: '1.5' }).success).toBe(false);
  });
  it('envelopes', () => {
    expect(successEnvelope(z.number()).safeParse({ success: true, data: 1 }).success).toBe(true);
    expect(
      errorEnvelope.safeParse({ success: false, data: null, message: 'm', code: 'internal_error' }).success,
    ).toBe(true);
    expect(errorEnvelope.safeParse({ success: false, data: null, message: 'm', code: 'nope' }).success).toBe(false);
  });
});

describe('queue', () => {
  it('job id has no colons', () => {
    expect(extractionJobId('abc-123', 2)).toBe('extract-abc-123-2');
    expect(extractionJobId('abc-123', 2)).not.toContain(':');
    expect(EXTRACTION_JOB_OPTIONS.attempts).toBe(1);
  });
});
