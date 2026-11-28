import { describe, expect, it } from 'vitest';
import { detailPollInterval, isInFlight, listPollInterval, POLL_MS } from './polling';

const doc = (status: string) => ({ status });
const detail = (status: string) => ({ version: { status } });

describe('listPollInterval', () => {
  it('polls while any document is queued or extracting', () => {
    expect(listPollInterval([doc('extracted'), doc('queued')])).toBe(POLL_MS);
    expect(listPollInterval([doc('extracting')])).toBe(POLL_MS);
  });

  it('does not poll when everything is settled, empty or not loaded', () => {
    expect(listPollInterval([doc('extracted'), doc('failed'), doc('superseded')])).toBe(false);
    expect(listPollInterval([])).toBe(false);
    expect(listPollInterval(undefined)).toBe(false);
  });
});

describe('detailPollInterval', () => {
  it('polls only while the shown version is queued or extracting', () => {
    expect(detailPollInterval(detail('queued'))).toBe(POLL_MS);
    expect(detailPollInterval(detail('extracting'))).toBe(POLL_MS);
    expect(detailPollInterval(detail('extracted'))).toBe(false);
    expect(detailPollInterval(detail('failed'))).toBe(false);
    expect(detailPollInterval(undefined)).toBe(false);
  });

  it('isInFlight matches only the two active statuses', () => {
    expect(['queued', 'extracting', 'extracted', 'failed', 'superseded'].filter(isInFlight)).toEqual([
      'queued',
      'extracting',
    ]);
  });
});
