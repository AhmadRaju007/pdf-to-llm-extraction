import type { DocumentListItem } from '@lomi/core';
import { reviewProgress } from '../lib/documents';

/**
 * A thin bar of reviewed/total for extracted documents, with the words that carry the meaning: "N need
 * review" in red, "All reviewed" when none are left. Other statuses show a dash.
 */
export function ReviewProgress({ item }: { item: DocumentListItem }) {
  if (item.status !== 'extracted') return <span className="text-muted-foreground">-</span>;
  const { reviewed, total } = reviewProgress(item);
  const percent = total === 0 ? 0 : Math.round((reviewed / total) * 100);
  return (
    <div className="grid w-40 gap-1.5">
      <div aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-border">
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      {item.needsReview > 0 ? (
        <span className="text-sm tabular-nums text-destructive">{item.needsReview} need review</span>
      ) : (
        <span className="text-sm text-muted-foreground">All reviewed</span>
      )}
    </div>
  );
}
