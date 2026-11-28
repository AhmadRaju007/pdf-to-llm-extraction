import { Link, useParams, useSearchParams } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { describeError } from '@/lib/errors';
import { useDocument } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { DocumentView } from '../components/DocumentView';
import { TOUCH_TEXT_BUTTON } from '../lib/touch';

function parseVersion(raw: string | null): number | null {
  if (raw === null) return null;
  const version = Number(raw);
  return Number.isInteger(version) && version > 0 ? version : null;
}

function DetailSkeleton() {
  return (
    <div className="grid gap-6" aria-label="Loading document" aria-busy="true">
      <Skeleton className="h-4 w-56" />
      <Skeleton className="h-9 w-2/3" />
      <div className="grid gap-12 lg:grid-cols-[minmax(0,48rem)_22rem]">
        <Skeleton className="h-96 w-full rounded-xl" />
        <div className="hidden gap-3 lg:grid">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    </div>
  );
}

export function DocumentDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const wantedVersion = parseVersion(searchParams.get('version'));
  const { data, error, isPending } = useDocument(id, wantedVersion);

  function showVersion(version: string | null) {
    const next = new URLSearchParams(searchParams);
    if (version === null) next.delete('version');
    else next.set('version', version);
    setSearchParams(next);
  }

  if (error) {
    return (
      <section className="grid justify-items-start gap-3">
        <Alert variant="destructive" role="alert">
          <AlertDescription>{describeError(error)}</AlertDescription>
        </Alert>
        <Link to="/" className={cn('inline-flex items-center text-sm text-primary underline underline-offset-4', TOUCH_TEXT_BUTTON)}>
          Back to documents
        </Link>
      </section>
    );
  }
  if (isPending || !data) return <DetailSkeleton />;

  return (
    <DocumentView
      key={`${data.id}:${data.version.version}`}
      data={data}
      onSelectVersion={(version) => showVersion(Number(version) === data.currentVersion ? null : version)}
      onShowCurrent={() => showVersion(null)}
    />
  );
}
