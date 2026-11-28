import type { DocumentListItem } from '@lomi/core';

export type DocumentFilter = 'all' | 'review' | 'active' | 'failed';

export const FILTER_PARAM = 'filter';

const FILTERS: readonly DocumentFilter[] = ['all', 'review', 'active', 'failed'];

export function parseFilter(raw: string | null): DocumentFilter {
  return FILTERS.find((filter) => filter === raw) ?? 'all';
}

export function isInProgress(item: DocumentListItem): boolean {
  return item.status === 'queued' || item.status === 'extracting';
}

export function needsReview(item: DocumentListItem): boolean {
  return item.status === 'extracted' && item.needsReview > 0;
}

export function matchesFilter(item: DocumentListItem, filter: DocumentFilter): boolean {
  if (filter === 'review') return needsReview(item);
  if (filter === 'active') return isInProgress(item);
  if (filter === 'failed') return item.status === 'failed';
  return true;
}

export type DocumentCounts = Record<DocumentFilter, number>;

export function countDocuments(items: readonly DocumentListItem[]): DocumentCounts {
  const counts: DocumentCounts = { all: items.length, review: 0, active: 0, failed: 0 };
  for (const item of items) {
    if (needsReview(item)) counts.review += 1;
    if (isInProgress(item)) counts.active += 1;
    if (item.status === 'failed') counts.failed += 1;
  }
  return counts;
}

export function filterPath(filter: DocumentFilter): string {
  return filter === 'all' ? '/' : `/?${FILTER_PARAM}=${filter}`;
}
