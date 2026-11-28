import { CircleAlertIcon, XIcon } from 'lucide-react';
import type { DocumentListItem } from '@lomi/core';
import { Link, useMatch, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocuments } from '@/lib/queries';
import { cn } from '@/lib/utils';
import {
  countByView,
  documentHref,
  filterDocuments,
  getQueueView,
  listHref,
  parseQueueView,
  QUEUE_VIEWS,
  type QueueView,
} from '../lib/queue-views';
import { ErrorAlert } from './ErrorAlert';
import { TruncatedText } from './TruncatedText';
import { UploadDocumentDialog } from './UploadDocumentDialog';

const ROW_CLASS =
  'flex min-h-11 items-center gap-2 px-3 text-sm outline-none hover:bg-sidebar-accent/60 aria-[current]:bg-sidebar-accent aria-[current]:text-sidebar-accent-foreground aria-[current]:ring-2 aria-[current]:ring-ring aria-[current]:ring-inset focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset lg:min-h-9';

const STATUS_DOT_CLASS: Record<string, string> = {
  queued: 'bg-status-queued-foreground',
  extracting: 'bg-status-extracting-foreground',
  extracted: 'bg-status-extracted-foreground',
  failed: 'bg-status-failed-foreground',
  superseded: 'bg-status-superseded-foreground',
};

function StatusDot({ status }: { status: string }) {
  return (
    <>
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', STATUS_DOT_CLASS[status] ?? 'bg-muted-foreground')} />
      <span className="sr-only">{status}</span>
    </>
  );
}

function RowTail({ document }: { document: DocumentListItem }) {
  if (document.status === 'failed') {
    return (
      <>
        <CircleAlertIcon className="size-4 shrink-0 text-destructive" aria-hidden="true" />
        <span className="sr-only">failed</span>
      </>
    );
  }
  if (document.status !== 'extracted') return null;
  return (
    <span className={cn('shrink-0 font-mono text-xs tabular-nums', document.needsReview > 0 ? 'text-destructive' : 'text-muted-foreground')}>
      {document.needsReview}
      <span className="sr-only"> need review</span>
    </span>
  );
}

interface ViewLinkProps {
  view: QueueView;
  count: number;
  active: boolean;
  href: string;
  onNavigate?: () => void;
}

function ViewLink({ view, count, active, href, onNavigate }: ViewLinkProps) {
  const alarming = view.id === 'review' || view.id === 'failed';
  return (
    <li>
      <Link to={href} aria-current={active ? 'true' : undefined} onClick={onNavigate} className={cn(ROW_CLASS, 'justify-between aria-[current]:font-medium aria-[current]:ring-0')}>
        <span className="truncate">{view.label}</span>
        <span className={cn('font-mono text-xs tabular-nums', alarming && count > 0 ? 'text-destructive' : 'text-muted-foreground')}>{count}</span>
      </Link>
    </li>
  );
}

interface Props {
  /** Called after a link is followed, so a sheet can close. */
  onNavigate?: () => void;
  /** Shows a close button (the pane lives in a sheet). */
  onClose?: () => void;
}

/** The queue: the four views with counts, then the documents of the open view. Shown on every route. */
export function QueuePane({ onNavigate, onClose }: Props) {
  const { data, error, isPending, refetch } = useDocuments();
  const [searchParams] = useSearchParams();
  const openDocumentId = useMatch('/documents/:id')?.params.id ?? null;
  const isOnList = useMatch('/') !== null;
  const activeView = parseQueueView(searchParams.get('filter'));
  const counts = countByView(data ?? []);
  const documents = filterDocuments(data ?? [], activeView);

  function viewHref(view: QueueView): string {
    return openDocumentId ? documentHref(openDocumentId, view.id) : listHref(view.id);
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between gap-2 border-b border-sidebar-border px-3 py-2">
        <h2 className="flex items-baseline gap-2 font-mono text-xs tracking-wide text-muted-foreground uppercase">
          Queue
          <span className="text-sm text-sidebar-foreground tabular-nums">{counts.all}</span>
        </h2>
        <div className="flex items-center gap-1">
          {isOnList ? null : <UploadDocumentDialog className="max-lg:h-11 lg:h-7" />}
          {onClose ? (
            <Button variant="ghost" size="icon" className="max-lg:size-11" onClick={onClose}>
              <XIcon />
              <span className="sr-only">Close queue</span>
            </Button>
          ) : null}
        </div>
      </div>
      <nav aria-label="Queue views" className="border-b border-sidebar-border py-1">
        <ul>
          {QUEUE_VIEWS.map((view) => (
            <ViewLink key={view.id} view={view} count={counts[view.id]} active={view.id === activeView} href={viewHref(view)} onNavigate={onNavigate} />
          ))}
        </ul>
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <div className="p-3">
            <ErrorAlert error={error} onRetry={() => void refetch()} />
          </div>
        ) : null}
        {isPending && !error ? <QueueSkeleton /> : null}
        {data && documents.length === 0 ? <p className="p-3 text-sm text-muted-foreground">{getQueueView(activeView).emptyText}</p> : null}
        {documents.length > 0 ? (
          <ul aria-label="Queue documents">
            {documents.map((document) => (
              <li key={document.id}>
                <Link
                  to={documentHref(document.id, activeView)}
                  aria-current={document.id === openDocumentId ? 'page' : undefined}
                  onClick={onNavigate}
                  className={ROW_CLASS}
                >
                  <StatusDot status={document.status} />
                  <TruncatedText text={document.title} className="flex-1" />
                  <RowTail document={document} />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function QueueSkeleton() {
  return (
    <div className="grid gap-2 p-3" aria-label="Loading queue">
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className="h-6 w-full" />
      ))}
    </div>
  );
}
