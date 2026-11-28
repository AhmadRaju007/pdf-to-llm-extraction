import type { DocumentListItem } from '@lomi/core';
import { isInFlight } from '@/lib/polling';

export type QueueViewId = 'review' | 'active' | 'failed' | 'all';

export interface QueueView {
  id: QueueViewId;
  label: string;
  /** Short name for the phone segmented control. */
  shortLabel: string;
  /** Value of the ?filter= query parameter, or null for the unfiltered view. */
  filterParam: string | null;
  emptyText: string;
}

const ALL_VIEW: QueueView = {
  id: 'all',
  label: 'All',
  shortLabel: 'All',
  filterParam: null,
  emptyText: 'No documents yet',
};

export const QUEUE_VIEWS: readonly QueueView[] = [
  { id: 'review', label: 'Needs review', shortLabel: 'Review', filterParam: 'review', emptyText: 'Nothing needs review' },
  { id: 'active', label: 'In progress', shortLabel: 'Active', filterParam: 'active', emptyText: 'Nothing is in progress' },
  { id: 'failed', label: 'Failed', shortLabel: 'Failed', filterParam: 'failed', emptyText: 'No failed documents' },
  ALL_VIEW,
];

export function parseQueueView(filterParam: string | null): QueueViewId {
  const match = QUEUE_VIEWS.find((view) => view.filterParam !== null && view.filterParam === filterParam);
  return match?.id ?? 'all';
}

export function getQueueView(id: QueueViewId): QueueView {
  return QUEUE_VIEWS.find((view) => view.id === id) ?? ALL_VIEW;
}

function matchesView(document: DocumentListItem, view: QueueViewId): boolean {
  if (view === 'review') return document.status === 'extracted' && document.needsReview > 0;
  if (view === 'active') return isInFlight(document.status);
  if (view === 'failed') return document.status === 'failed';
  return true;
}

export function filterDocuments(documents: readonly DocumentListItem[], view: QueueViewId): DocumentListItem[] {
  return documents.filter((document) => matchesView(document, view));
}

export function countByView(documents: readonly DocumentListItem[]): Record<QueueViewId, number> {
  return {
    review: filterDocuments(documents, 'review').length,
    active: filterDocuments(documents, 'active').length,
    failed: filterDocuments(documents, 'failed').length,
    all: documents.length,
  };
}

function withFilter(path: string, view: QueueViewId): string {
  const { filterParam } = getQueueView(view);
  return filterParam === null ? path : `${path}?filter=${filterParam}`;
}

export function listHref(view: QueueViewId): string {
  return withFilter('/', view);
}

export function documentHref(documentId: string, view: QueueViewId): string {
  return withFilter(`/documents/${encodeURIComponent(documentId)}`, view);
}

/** The document before (-1) or after (+1) the open one in the queue; null when the queue is empty. */
export function adjacentDocumentId(
  documents: readonly DocumentListItem[],
  currentId: string | null,
  direction: 1 | -1,
): string | null {
  if (documents.length === 0) return null;
  const currentIndex = documents.findIndex((document) => document.id === currentId);
  if (currentIndex === -1) {
    const fallback = direction === 1 ? documents[0] : documents[documents.length - 1];
    return fallback?.id ?? null;
  }
  const nextIndex = (currentIndex + direction + documents.length) % documents.length;
  return documents[nextIndex]?.id ?? null;
}
