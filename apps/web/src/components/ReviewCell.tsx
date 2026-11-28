import type { DocumentListItem } from '@lomi/core';

/** "2 need review" with the number in red, "All reviewed", or "-" while there is nothing to review yet. */
export function ReviewSummary({ item }: { item: DocumentListItem }) {
  if (item.status !== 'extracted') return <span className="text-muted-foreground">-</span>;
  if (item.needsReview === 0) return <span className="text-muted-foreground">All reviewed</span>;
  return (
    <span className="tabular-nums">
      <span className="font-semibold text-destructive">{item.needsReview}</span> need review
    </span>
  );
}
