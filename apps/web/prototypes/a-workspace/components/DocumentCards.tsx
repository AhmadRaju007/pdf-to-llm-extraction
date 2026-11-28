import type { DocumentListItem } from '@lomi/core';
import { Link } from 'react-router';
import { StatusBadge } from '@/components/StatusBadge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { failureText } from '../lib/failure-text';
import { ReviewSummary } from './ReviewCell';
import { TitleTooltip } from './TitleTooltip';
import { WarningsMarker } from './WarningsMarker';

function DocumentCard({ item }: { item: DocumentListItem }) {
  const failure = item.status === 'failed' ? failureText(item) : null;
  return (
    <li>
      <Link
        to={`/documents/${item.id}`}
        className="block min-h-11 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Card size="sm" className="transition-colors hover:bg-muted/50">
          <CardContent className="grid gap-2">
            <TitleTooltip title={item.title}>
              <p className="line-clamp-2 font-heading text-base leading-snug font-medium wrap-anywhere">{item.title}</p>
            </TitleTooltip>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <StatusBadge status={item.status} />
              <span className="font-mono text-sm tabular-nums">v{item.currentVersion}</span>
              <span className="text-sm text-muted-foreground">{DOCUMENT_TYPE_LABELS[item.type]}</span>
            </div>
            {failure ? <p className="text-xs text-muted-foreground">{failure}</p> : null}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <ReviewSummary item={item} />
              {item.hasWarnings ? <WarningsMarker /> : null}
            </div>
          </CardContent>
        </Card>
      </Link>
    </li>
  );
}

export function DocumentCards({ items }: { items: readonly DocumentListItem[] }) {
  return (
    <ul className="grid gap-3" aria-label="Documents">
      {items.map((item) => (
        <DocumentCard key={item.id} item={item} />
      ))}
    </ul>
  );
}

const SKELETON_CARDS = ['one', 'two', 'three', 'four'] as const;

export function DocumentCardsSkeleton() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Loading documents">
      {SKELETON_CARDS.map((card) => (
        <Skeleton key={card} className="h-28 rounded-xl" />
      ))}
    </div>
  );
}
