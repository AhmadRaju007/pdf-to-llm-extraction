import type { DocumentListItem } from '@lomi/core';
import { describe, expect, it } from 'vitest';
import { countDocuments, filterPath, matchesFilter, parseFilter } from './filters';

function makeItem(over: Partial<DocumentListItem>): DocumentListItem {
  return {
    id: 'd',
    type: 'invoice',
    title: 't.pdf',
    currentVersion: 1,
    status: 'extracted',
    needsReview: 0,
    hasWarnings: false,
    errorCode: null,
    errorMessage: null,
    updatedAt: '',
    ...over,
  };
}

const reviewable = makeItem({ id: 'a', status: 'extracted', needsReview: 2 });
const reviewed = makeItem({ id: 'b', status: 'extracted', needsReview: 0 });
const queued = makeItem({ id: 'c', status: 'queued' });
const extracting = makeItem({ id: 'd', status: 'extracting' });
const failed = makeItem({ id: 'e', status: 'failed' });
const all = [reviewable, reviewed, queued, extracting, failed];

describe('document filters', () => {
  it('review keeps only extracted documents that still need review', () => {
    expect(all.filter((item) => matchesFilter(item, 'review'))).toEqual([reviewable]);
  });

  it('active keeps queued and extracting documents', () => {
    expect(all.filter((item) => matchesFilter(item, 'active'))).toEqual([queued, extracting]);
  });

  it('failed keeps only failed documents', () => {
    expect(all.filter((item) => matchesFilter(item, 'failed'))).toEqual([failed]);
  });

  it('all keeps everything', () => {
    expect(all.filter((item) => matchesFilter(item, 'all'))).toEqual(all);
  });

  it('an unknown or missing filter value falls back to all', () => {
    expect(parseFilter('bogus')).toBe('all');
    expect(parseFilter(null)).toBe('all');
    expect(parseFilter('failed')).toBe('failed');
  });

  it('counts each view from the list', () => {
    expect(countDocuments(all)).toEqual({ all: 5, review: 1, active: 2, failed: 1 });
  });

  it('builds the path of each view', () => {
    expect(filterPath('all')).toBe('/');
    expect(filterPath('review')).toBe('/?filter=review');
  });
});
