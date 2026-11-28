import { describe, expect, it } from 'vitest';
import { detailPollInterval, isInFlight, listPollInterval, POLL_ERROR_MAX_MS, POLL_MS } from './polling';

const doc = (status: string) => ({ status });
const detail = (status: string) => ({ version: { status } });

const settled = { errorUpdateCount: 0, errorUpdatedAt: 0, dataUpdateCount: 1, dataUpdatedAt: 1_000 };

const listState = (items: { status: string }[] | undefined) => ({ ...settled, data: items, status: 'success' as const });
const detailState = (status: string | undefined) => ({
  ...settled,
  data: status ? detail(status) : undefined,
  status: 'success' as const,
});

// TanStack resets fetchFailureCount when each fetch starts, so these counters and timestamps are what survive polls.
const neverLoaded = (consecutiveErrors: number) => ({
  data: undefined,
  status: 'error' as const,
  errorUpdateCount: consecutiveErrors,
  errorUpdatedAt: 50_000,
  dataUpdateCount: 0,
  dataUpdatedAt: 0,
});
const failingFor = <T>(data: T, outageMs: number) => ({
  data,
  status: 'error' as const,
  errorUpdateCount: 3,
  errorUpdatedAt: 1_000 + outageMs,
  dataUpdateCount: 1,
  dataUpdatedAt: 1_000,
});

describe('listPollInterval', () => {
  it('polls while any document is queued or extracting', () => {
    expect(listPollInterval(listState([doc('extracted'), doc('queued')]))).toBe(POLL_MS);
    expect(listPollInterval(listState([doc('extracting')]))).toBe(POLL_MS);
  });

  it('does not poll when everything is settled, empty or not loaded', () => {
    expect(listPollInterval(listState([doc('extracted'), doc('failed'), doc('superseded')]))).toBe(false);
    expect(listPollInterval(listState([]))).toBe(false);
    expect(listPollInterval(listState(undefined))).toBe(false);
  });

  it('keeps polling after a 503 on first load, doubling per failed poll up to the cap', () => {
    const intervals = [1, 2, 3, 4, 5, 9].map((count) => listPollInterval(neverLoaded(count)));
    expect(intervals).toEqual([2000, 4000, 8000, 16000, 30000, 30000]);
  });

  it('keeps polling after a 503 even when nothing was in flight, waiting about as long as the outage so far', () => {
    expect(listPollInterval(failingFor([doc('extracted')], 500))).toBe(POLL_MS);
    expect(listPollInterval(failingFor([doc('extracted')], 9_000))).toBe(9_000);
    expect(listPollInterval(failingFor([doc('extracted')], 120_000))).toBe(POLL_ERROR_MAX_MS);
  });

  it('returns to the normal rule after a success following an error', () => {
    expect(listPollInterval(listState([doc('queued')]))).toBe(POLL_MS);
    expect(listPollInterval(listState([doc('extracted')]))).toBe(false);
  });
});

describe('detailPollInterval', () => {
  it('polls only while the shown version is queued or extracting', () => {
    expect(detailPollInterval(detailState('queued'))).toBe(POLL_MS);
    expect(detailPollInterval(detailState('extracting'))).toBe(POLL_MS);
    expect(detailPollInterval(detailState('extracted'))).toBe(false);
    expect(detailPollInterval(detailState('failed'))).toBe(false);
    expect(detailPollInterval(detailState(undefined))).toBe(false);
  });

  it('keeps polling after a 503 on first load, then backs off up to the cap', () => {
    const intervals = [1, 2, 3, 6].map((count) => detailPollInterval(neverLoaded(count)));
    expect(intervals).toEqual([2000, 4000, 8000, 30000]);
  });

  it('keeps polling after a 503 even when the shown version is settled', () => {
    expect(detailPollInterval(failingFor(detail('extracted'), 4_000))).toBe(4_000);
  });

  it('isInFlight matches only the two active statuses', () => {
    expect(['queued', 'extracting', 'extracted', 'failed', 'superseded'].filter(isInFlight)).toEqual([
      'queued',
      'extracting',
    ]);
  });
});
