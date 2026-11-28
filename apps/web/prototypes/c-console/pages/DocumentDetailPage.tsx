import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { serverMessage } from '@/lib/errors';
import { useDocument, useRetry } from '@/lib/queries';
import type { DocumentDetail } from '@lomi/core';
import { DetailDesktop } from '../components/DetailDesktop';
import { DetailPhone } from '../components/DetailPhone';
import { DetailTablet } from '../components/DetailTablet';
import type { ReviewMode } from '../components/ValueDetails';
import { ErrorAlert } from '../components/ErrorAlert';
import { useLayoutMode } from '../hooks/use-layout-mode';
import { useSceneActions } from '../hooks/use-scene-actions';
import { useShortcuts } from '../hooks/use-shortcuts';
import { useValueReview } from '../hooks/use-value-review';
import { notifyError, notifySuccess } from '../lib/notify';
import { orderValues } from '../lib/value-order';

function parseVersion(raw: string | null): number | null {
  if (raw === null) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function reviewModeFor(data: DocumentDetail): ReviewMode {
  if (!data.isCurrent) return 'hidden';
  return data.version.status === 'extracted' ? 'enabled' : 'disabled';
}

function DetailSkeleton() {
  return (
    <div className="grid gap-3 p-4" aria-label="Loading document">
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-8 w-2/3" />
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} className="h-9 w-full" />
      ))}
    </div>
  );
}

/** One version of one document, with its own selection state (the page remounts it per version). */
function DocumentDetailView({ data }: { data: DocumentDetail }) {
  const mode = useLayoutMode();
  const [searchParams, setSearchParams] = useSearchParams();
  const retry = useRetry(data.id);
  const values = useMemo(() => orderValues(data.values), [data.values]);
  const reviewMode = reviewModeFor(data);
  const canReview = reviewMode === 'enabled';
  const review = useValueReview({ documentId: data.id, values, canReview });

  useShortcuts({
    j: () => review.stepSelection(1),
    k: () => review.stepSelection(-1),
    a: canReview ? () => review.approveValue() : undefined,
    c: canReview ? () => review.openCorrection() : undefined,
  });
  useSceneActions({ documentId: data.id, values, review, canReview });

  function changeVersionParam(version: number | null) {
    const next = new URLSearchParams(searchParams);
    if (version === null) next.delete('version');
    else next.set('version', String(version));
    setSearchParams(next);
  }

  function selectVersion(value: string) {
    changeVersionParam(Number(value) === data.currentVersion ? null : Number(value));
  }

  function retryExtraction() {
    retry.mutate(undefined, {
      onSuccess: () => notifySuccess('Extraction queued again.'),
      onError: (error) => notifyError(serverMessage(error)),
    });
  }

  const props = {
    data,
    values,
    review,
    reviewMode,
    retrying: retry.isPending,
    onSelectVersion: selectVersion,
    onShowCurrent: () => changeVersionParam(null),
    onRetry: retryExtraction,
  };
  if (mode === 'desktop') return <DetailDesktop {...props} />;
  if (mode === 'tablet') return <DetailTablet {...props} />;
  return <DetailPhone {...props} />;
}

/** `/documents/:id`: loads the document, then shows it in the layout for the screen size. */
export function DocumentDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { data, error, isPending, refetch } = useDocument(id, parseVersion(searchParams.get('version')));

  if (error) {
    return (
      <section className="grid content-start gap-3 p-4">
        <ErrorAlert error={error} onRetry={() => void refetch()} />
        <div>
          <Button asChild variant="outline" className="max-lg:h-11">
            <Link to="/">Back to documents</Link>
          </Button>
        </div>
      </section>
    );
  }
  if (isPending || !data) return <DetailSkeleton />;
  return <DocumentDetailView key={`${data.id}:${data.version.version}`} data={data} />;
}
