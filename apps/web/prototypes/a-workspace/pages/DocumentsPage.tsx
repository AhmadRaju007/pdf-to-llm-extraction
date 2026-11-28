import { useState } from 'react';
import type { DocumentListItem } from '@lomi/core';
import { UploadIcon } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { describeError } from '@/lib/errors';
import { useDocuments } from '@/lib/queries';
import { DocumentCards, DocumentCardsSkeleton } from '../components/DocumentCards';
import { DocumentTable, DocumentTableSkeleton } from '../components/DocumentTable';
import { DocumentsEmpty } from '../components/DocumentsEmpty';
import { UploadDocumentDialog } from '../components/UploadDocumentDialog';
import { useIsMd } from '../hooks/use-media-query';
import { FILTER_PARAM, matchesFilter, parseFilter } from '../lib/document-filters';
import { navItemFor } from '../lib/nav-items';
import { TOUCH_BUTTON } from '../lib/touch';

function LoadingDocuments({ isMd }: { isMd: boolean }) {
  return isMd ? <DocumentTableSkeleton /> : <DocumentCardsSkeleton />;
}

function DocumentResults({ items, isMd }: { items: DocumentListItem[]; isMd: boolean }) {
  return isMd ? <DocumentTable items={items} /> : <DocumentCards items={items} />;
}

export function DocumentsPage() {
  const [searchParams] = useSearchParams();
  const filter = parseFilter(searchParams.get(FILTER_PARAM));
  const { data, error, isPending, refetch } = useDocuments();
  const [uploadOpen, setUploadOpen] = useState(false);
  const isMd = useIsMd();

  const visible = data?.filter((item) => matchesFilter(item, filter)) ?? [];
  const showSkeleton = isPending && !error;

  return (
    <section className="mx-auto grid max-w-6xl gap-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold">
          {navItemFor(filter).heading}
          {data ? <span className="ml-2 font-normal text-muted-foreground tabular-nums">{visible.length}</span> : null}
        </h1>
        <Button className={TOUCH_BUTTON} onClick={() => setUploadOpen(true)}>
          <UploadIcon aria-hidden="true" /> Upload document
        </Button>
      </header>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="grid gap-3">
            <p>{describeError(error)}</p>
            <div>
              <Button variant="outline" className={TOUCH_BUTTON} onClick={() => void refetch()}>
                Try again
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      {showSkeleton ? <LoadingDocuments isMd={isMd} /> : null}
      {data && visible.length === 0 ? <DocumentsEmpty filter={filter} onUpload={() => setUploadOpen(true)} /> : null}
      {visible.length > 0 ? <DocumentResults items={visible} isMd={isMd} /> : null}

      <UploadDocumentDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </section>
  );
}
