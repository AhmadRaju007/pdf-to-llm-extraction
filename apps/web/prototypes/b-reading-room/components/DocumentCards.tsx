import { TriangleAlertIcon } from 'lucide-react';
import type { DocumentListItem } from '@lomi/core';
import { Link } from 'react-router';
import { StatusBadge } from '@/components/StatusBadge';
import { Card } from '@/components/ui/card';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { failureText } from '../lib/documents';

function DocumentCard({ item }: { item: DocumentListItem }) {
  const message = item.status === 'failed' ? failureText(item) : null;
  return (
    <li>
      <Link to={`/documents/${item.id}`} className="block rounded-xl">
        <Card className="gap-2 transition-colors hover:bg-muted/50">
          <div className="grid gap-2 px-4">
            <h2 className="font-heading text-base leading-snug font-medium break-words">{item.title}</h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <StatusBadge status={item.status} />
              <span className="font-mono tabular-nums">v{item.currentVersion}</span>
              <span className="text-muted-foreground">{DOCUMENT_TYPE_LABELS[item.type]}</span>
            </div>
            {message ? <p className="text-xs text-muted-foreground">{message}</p> : null}
            {item.status === 'extracted' && item.needsReview > 0 ? (
              <p className="text-sm tabular-nums text-destructive">{item.needsReview} need review</p>
            ) : null}
            {item.hasWarnings ? (
              <span className="inline-flex items-center gap-1 text-sm">
                <TriangleAlertIcon className="size-4 text-status-pending-foreground" aria-hidden="true" />
                <span>Has warnings</span>
              </span>
            ) : null}
          </div>
        </Card>
      </Link>
    </li>
  );
}

/** Below md: each document is one card and the whole card is the link. */
export function DocumentCards({ items }: { items: readonly DocumentListItem[] }) {
  return (
    <ul className="grid gap-3">
      {items.map((item) => (
        <DocumentCard key={item.id} item={item} />
      ))}
    </ul>
  );
}
