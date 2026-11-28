import { Link, useParams, useSearchParams } from 'react-router';
import { DetailSkeleton } from '@/components/DetailSkeleton';
import { DocumentWorkspace } from '@/components/DocumentWorkspace';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ErrorState } from '@/components/ErrorState';
import { Button } from '@/components/ui/button';
import { describeError } from '@/lib/errors';
import { useDocument } from '@/lib/queries';
import { TOUCH_BUTTON } from '@/lib/touch';

function parseVersion(raw: string | null): number | null {
  if (raw === null) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function DetailError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <section className="mx-auto grid max-w-3xl gap-3">
      <Alert variant="destructive" role="alert">
        <AlertDescription>{describeError(error)}</AlertDescription>
      </Alert>
      <div className="flex flex-wrap gap-2">
        <Button className={TOUCH_BUTTON} onClick={onRetry}>
          Try again
        </Button>
        <Button asChild variant="outline" className={TOUCH_BUTTON}>
          <Link to="/">Back to documents</Link>
        </Button>
      </div>
    </section>
  );
}

export function DocumentDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { data, error, isPending, refetch } = useDocument(id, parseVersion(searchParams.get('version')));

  if (!data && error) return <DetailError error={error} onRetry={() => void refetch()} />;
  if (isPending || !data) return <DetailSkeleton />;
  return (
    <>
      {error ? (
        <div className="mx-auto mb-4 max-w-6xl">
          <ErrorState message={describeError(error)} onRetry={() => void refetch()} />
        </div>
      ) : null}
      <DocumentWorkspace key={data.id} data={data} />
    </>
  );
}
