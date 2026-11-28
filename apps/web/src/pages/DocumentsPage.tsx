import { useState } from 'react';
import type { DocumentListItem } from '@lomi/core';
import { UploadIcon } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { DocumentCards } from '@/components/DocumentCards';
import { DocumentTable } from '@/components/DocumentTable';
import { DocumentsEmpty } from '@/components/DocumentsEmpty';
import { DocumentsSkeleton } from '@/components/DocumentsSkeleton';
import { ErrorState } from '@/components/ErrorState';
import { UploadDocumentDialog } from '@/components/UploadDocumentDialog';
import { Button } from '@/components/ui/button';
import { useIsMd } from '@/hooks/use-media-query';
import { describeError } from '@/lib/errors';
import { FILTER_PARAM, matchesFilter, parseFilter } from '@/lib/filters';
import { navItemFor } from '@/lib/nav-items';
import { useDocuments } from '@/lib/queries';
import { TOUCH_BUTTON } from '@/lib/touch';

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
    <section className="mx-auto grid max-w-6xl gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold">
          {navItemFor(filter).heading}
          {data ? <span className="ml-2 font-normal text-muted-foreground tabular-nums">{visible.length}</span> : null}
        </h1>
        <Button className={TOUCH_BUTTON} onClick={() => setUploadOpen(true)}>
          <UploadIcon aria-hidden="true" /> Upload document
        </Button>
      </header>

      {error ? <ErrorState message={describeError(error)} onRetry={() => void refetch()} /> : null}
      {showSkeleton ? <DocumentsSkeleton isMd={isMd} /> : null}
      {data && visible.length === 0 ? <DocumentsEmpty filter={filter} onUpload={() => setUploadOpen(true)} /> : null}
      {visible.length > 0 ? <DocumentResults items={visible} isMd={isMd} /> : null}

      <UploadDocumentDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </section>
  );
}
