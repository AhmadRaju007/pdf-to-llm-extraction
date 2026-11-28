import { useSearchParams } from 'react-router';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocuments } from '@/lib/queries';
import { DocumentsEmpty } from '../components/DocumentsEmpty';
import { DocumentsTable } from '../components/DocumentsTable';
import { ErrorAlert } from '../components/ErrorAlert';
import { PhoneDocumentList } from '../components/PhoneDocumentList';
import { PhoneViewTabs } from '../components/PhoneViewTabs';
import { QueueSheetButton } from '../components/QueueSheetButton';
import { UploadDocumentDialog } from '../components/UploadDocumentDialog';
import { useLayoutMode } from '../hooks/use-layout-mode';
import { filterDocuments, getQueueView, parseQueueView, type QueueViewId } from '../lib/queue-views';
import type { DocumentListItem } from '@lomi/core';

function ListSkeleton() {
  return (
    <div className="grid gap-2" aria-label="Loading documents">
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className="h-9 w-full" />
      ))}
    </div>
  );
}

interface BodyProps {
  documents: readonly DocumentListItem[];
  view: QueueViewId;
}

function ListBody({ documents, view }: BodyProps) {
  const mode = useLayoutMode();
  if (documents.length === 0) return <DocumentsEmpty view={view} />;
  if (mode === 'phone') return <PhoneDocumentList documents={documents} view={view} />;
  return <DocumentsTable documents={documents} view={view} />;
}

/** `/`: the documents of the open queue view, as a table (tablet, desktop) or cards (phone). */
export function DocumentsPage() {
  const mode = useLayoutMode();
  const [searchParams] = useSearchParams();
  const { data, error, isPending, refetch } = useDocuments();
  const view = parseQueueView(searchParams.get('filter'));
  const documents = filterDocuments(data ?? [], view);

  const body = (
    <>
      {error ? <ErrorAlert error={error} onRetry={() => void refetch()} /> : null}
      {isPending && !error ? <ListSkeleton /> : null}
      {data ? <ListBody documents={documents} view={view} /> : null}
    </>
  );

  return (
    <section aria-label="Documents" className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2">
        <div className="flex items-center gap-3">
          {mode === 'tablet' ? <QueueSheetButton /> : null}
          <h1 className="font-heading text-xl font-semibold">Documents</h1>
          <span className="font-mono text-xs text-muted-foreground">{getQueueView(view).label}</span>
        </div>
        <UploadDocumentDialog className="max-lg:h-11" />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 lg:p-0">
        {mode === 'phone' ? (
          <PhoneViewTabs documents={data ?? []} view={view}>
            <div className="grid gap-3">{body}</div>
          </PhoneViewTabs>
        ) : (
          body
        )}
      </div>
    </section>
  );
}
