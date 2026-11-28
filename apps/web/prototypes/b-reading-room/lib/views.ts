import type { DocumentListItem } from '@lomi/core';

export type ViewId = 'all' | 'review' | 'active' | 'failed';

export interface ViewDefinition {
  id: ViewId;
  /** Tab label in the top bar. */
  label: string;
  /** Heading of the list page for this view. */
  heading: string;
  /** Value of the ?filter query parameter, or null for the unfiltered list. */
  filter: string | null;
  to: string;
}

const ALL_VIEW: ViewDefinition = { id: 'all', label: 'All documents', heading: 'Documents', filter: null, to: '/' };

export const VIEWS: readonly ViewDefinition[] = [
  ALL_VIEW,
  { id: 'review', label: 'Needs review', heading: 'Needs review', filter: 'review', to: '/?filter=review' },
  { id: 'active', label: 'In progress', heading: 'In progress', filter: 'active', to: '/?filter=active' },
  { id: 'failed', label: 'Failed', heading: 'Failed', filter: 'failed', to: '/?filter=failed' },
];

export function parseView(filter: string | null): ViewId {
  return VIEWS.find((view) => view.filter === filter)?.id ?? 'all';
}

export function viewDefinition(id: ViewId): ViewDefinition {
  return VIEWS.find((view) => view.id === id) ?? ALL_VIEW;
}

function isInProgress(item: DocumentListItem): boolean {
  return item.status === 'queued' || item.status === 'extracting';
}

export function matchesView(item: DocumentListItem, view: ViewId): boolean {
  if (view === 'review') return item.status === 'extracted' && item.needsReview > 0;
  if (view === 'active') return isInProgress(item);
  if (view === 'failed') return item.status === 'failed';
  return true;
}

export function countsByView(items: readonly DocumentListItem[]): Record<ViewId, number> {
  const counts: Record<ViewId, number> = { all: items.length, review: 0, active: 0, failed: 0 };
  for (const item of items) {
    if (matchesView(item, 'review')) counts.review += 1;
    if (matchesView(item, 'active')) counts.active += 1;
    if (matchesView(item, 'failed')) counts.failed += 1;
  }
  return counts;
}
