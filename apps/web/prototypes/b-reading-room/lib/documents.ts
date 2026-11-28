import { fieldsFor } from '@lomi/core';
import type { DocumentListItem } from '@lomi/core';
import { messageForCode } from '@/lib/errors';

/** The version's own failure message (more specific than the per-code text), else the text for its code. */
export function failureText(item: Pick<DocumentListItem, 'errorCode' | 'errorMessage'>): string | null {
  return item.errorMessage?.trim() ? item.errorMessage : messageForCode(item.errorCode);
}

export interface ReviewProgressNumbers {
  reviewed: number;
  total: number;
}

/** How many of a document's values are reviewed. The list only carries "needs review", so the total is the type's field count. */
export function reviewProgress(item: DocumentListItem): ReviewProgressNumbers {
  const total = fieldsFor(item.type).length;
  return { reviewed: Math.max(0, total - item.needsReview), total };
}
