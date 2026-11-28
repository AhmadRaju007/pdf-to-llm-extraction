import type { DocumentListItem } from '@lomi/core';
import { useQuery } from '@tanstack/react-query';
import { documentsKey } from '@/lib/queries';
import { countDocuments, type DocumentCounts } from '../lib/document-filters';

/**
 * Counts for the navigation, read from the cached documents list. The observer is disabled, so this never
 * makes a request: the list page (useDocuments) fills and refreshes the cache. Null while the cache is empty.
 */
export function useDocumentCounts(): DocumentCounts | null {
  const { data } = useQuery<DocumentListItem[]>({ queryKey: documentsKey, enabled: false });
  return data ? countDocuments(data) : null;
}
