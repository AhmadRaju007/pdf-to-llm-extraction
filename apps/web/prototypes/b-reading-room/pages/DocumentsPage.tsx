import { FileTextIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { describeError } from '@/lib/errors';
import { useDocuments } from '@/lib/queries';
import { DocumentCards } from '../components/DocumentCards';
import { DocumentsTable } from '../components/DocumentsTable';
import { UploadDocumentDialog } from '../components/UploadDocumentDialog';
import { MEDIA_MD, useMediaQuery } from '../hooks/useMediaQuery';
import { TOUCH_BUTTON } from '../lib/touch';
import { matchesView, parseView, viewDefinition, type ViewId } from '../lib/views';

function ListSkeleton({ asCards }: { asCards: boolean }) {
  if (asCards) {
    return (
      <div className="grid gap-3" aria-label="Loading documents" aria-busy="true">
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-28 w-full rounded-xl" />
        ))}
      </div>
    );
  }
  return (
    <div className="grid gap-2" aria-label="Loading documents" aria-busy="true">
      {[0, 1, 2, 3].map((row) => (
        <Skeleton key={row} className="h-14 w-full" />
      ))}
    </div>
  );
}

function EmptyList({ view }: { view: ViewId }) {
  const isFiltered = view !== 'all';
  return (
    <Empty className="border py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileTextIcon />
        </EmptyMedia>
        <EmptyTitle>{isFiltered ? 'Nothing in this view' : 'No documents yet'}</EmptyTitle>
        <EmptyDescription>
          {isFiltered ? (
            <>
              No documents match this view. <Link to="/">Show all documents</Link>
            </>
          ) : (
            'Upload a PDF to get started.'
          )}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function DocumentsPage() {
  const [searchParams] = useSearchParams();
  const view = parseView(searchParams.get('filter'));
  const { heading } = viewDefinition(view);
  const { data, error, isPending, refetch } = useDocuments();
  const isWide = useMediaQuery(MEDIA_MD);
  const items = (data ?? []).filter((item) => matchesView(item, view));

  return (
    <section className="grid max-w-6xl gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-heading text-3xl font-medium tracking-tight">{heading}</h1>
        <UploadDocumentDialog />
      </div>
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription className="grid justify-items-start gap-2">
            <p>{describeError(error)}</p>
            <Button variant="outline" className={TOUCH_BUTTON} onClick={() => void refetch()}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      {isPending && !error ? <ListSkeleton asCards={!isWide} /> : null}
      {data && items.length === 0 ? <EmptyList view={view} /> : null}
      {data && items.length > 0 ? isWide ? <DocumentsTable items={items} /> : <DocumentCards items={items} /> : null}
    </section>
  );
}
