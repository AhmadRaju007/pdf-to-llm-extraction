import type { DocumentListItem } from '@lomi/core';
import { cn } from '@/lib/utils';

/** "N need review" with the count in red; a dash for documents that are not extracted. */
export function NeedsReviewCount({ document }: { document: DocumentListItem }) {
  if (document.status !== 'extracted') return <span className="text-muted-foreground">-</span>;
  return (
    <span className="tabular-nums">
      <span className={cn('font-mono font-medium', document.needsReview > 0 ? 'text-destructive' : 'text-muted-foreground')}>
        {document.needsReview}
      </span>{' '}
      <span className="text-muted-foreground">need review</span>
    </span>
  );
}
