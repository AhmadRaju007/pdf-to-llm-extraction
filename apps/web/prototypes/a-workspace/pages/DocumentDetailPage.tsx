import { Link, useParams, useSearchParams } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { describeError } from '@/lib/errors';
import { useDocument } from '@/lib/queries';
import { DocumentWorkspace } from '../components/DocumentWorkspace';
import { TOUCH_BUTTON } from '../lib/touch';

function parseVersion(raw: string | null): number | null {
  if (raw === null) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function DetailError({ error }: { error: unknown }) {
  return (
    <section className="mx-auto grid max-w-3xl gap-3 p-4 sm:p-6">
      <Alert variant="destructive">
        <AlertDescription>{describeError(error)}</AlertDescription>
      </Alert>
      <div>
        <Button asChild variant="outline" className={TOUCH_BUTTON}>
          <Link to="/">Back to documents</Link>
        </Button>
      </div>
    </section>
  );
}

function DetailSkeleton() {
  return (
    <section className="grid gap-4 p-4 sm:p-6" aria-busy="true" aria-label="Loading document">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      <div className="grid gap-4 lg:grid-cols-[45fr_55fr]">
        <Skeleton className="h-96 rounded-xl" />
        <Skeleton className="hidden h-96 rounded-xl lg:block" />
      </div>
    </section>
  );
}

export function DocumentDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { data, error, isPending } = useDocument(id, parseVersion(searchParams.get('version')));

  if (error) return <DetailError error={error} />;
  if (isPending || !data) return <DetailSkeleton />;
  return <DocumentWorkspace key={data.id} data={data} />;
}
