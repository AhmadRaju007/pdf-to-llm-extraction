import { useMemo, useState } from 'react';
import { TriangleAlertIcon } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { ParsedTextPanel } from '@/components/ParsedTextPanel';
import { StatusBadge } from '@/components/StatusBadge';
import { summaryLine } from '@/components/SummaryLine';
import { UploadVersion } from '@/components/UploadVersion';
import { ValueItem } from '@/components/ValueItem';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { describeError, messageForCode, serverMessage } from '@/lib/errors';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { useBreadcrumbTitle } from '@/hooks/use-breadcrumb-title';
import { useDocument, useRetry } from '@/lib/queries';

function parseVersion(raw: string | null): number | null {
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function DocumentDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const wanted = parseVersion(searchParams.get('version'));
  const { data, error, isPending } = useDocument(id, wanted);
  const retry = useRetry(id);
  useBreadcrumbTitle(data?.title ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Values that still need a review come first; registry order is kept inside each group.
  const values = useMemo(() => {
    const all = data?.values ?? [];
    return [...all.filter((v) => v.state === 'pending'), ...all.filter((v) => v.state !== 'pending')];
  }, [data?.values]);

  if (error) {
    return (
      <section className="grid gap-3">
        <Alert variant="destructive" role="alert">
          <AlertDescription>{describeError(error)}</AlertDescription>
        </Alert>
        <Link to="/" className="text-sm underline">
          Back to documents
        </Link>
      </section>
    );
  }
  if (isPending || !data) return <Skeleton className="h-40 w-full" />;

  const { version } = data;
  const extracted = version.status === 'extracted';
  const reviewMode = !data.isCurrent ? 'hidden' : extracted ? 'enabled' : 'disabled';
  const selected = values.find((v) => v.id === selectedId) ?? null;

  function selectVersion(value: string) {
    const next = new URLSearchParams(searchParams);
    if (Number(value) === data?.currentVersion) next.delete('version');
    else next.set('version', value);
    setSearchParams(next);
    setSelectedId(null);
  }

  function showCurrent() {
    const next = new URLSearchParams(searchParams);
    next.delete('version');
    setSearchParams(next);
    setSelectedId(null);
  }

  function doRetry() {
    retry.mutate(undefined, {
      onSuccess: () => toast.success('Extraction queued again.'),
      onError: (e) => toast.error(serverMessage(e)),
    });
  }

  return (
    <section className="grid gap-4">
      <Link to="/" className="text-sm underline">
        Back to documents
      </Link>
      <header className="grid gap-2">
        <h2 className="text-lg font-medium">{data.title}</h2>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>{DOCUMENT_TYPE_LABELS[data.type]}</span>
          <StatusBadge status={version.status} />
          <span>
            Version <span className="font-mono tabular-nums">{version.version}</span>
            {data.isCurrent ? ' (current)' : ''}
          </span>
          <div className="flex items-center gap-2">
            <Label htmlFor="version-select">View version</Label>
            <Select value={String(version.version)} onValueChange={selectVersion}>
              <SelectTrigger id="version-select" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {data.versions.map((v) => (
                  <SelectItem key={v.version} value={String(v.version)}>
                    v{v.version}
                    {v.version === data.currentVersion ? ' (current)' : ''} - {v.status}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {extracted ? <p className="text-sm">{summaryLine(data.summary)}</p> : null}
        {!data.isCurrent ? (
          <Alert>
            <AlertDescription>
              You are viewing an older version (read-only).{' '}
              <button type="button" className="underline" onClick={showCurrent}>
                Go to the current version
              </button>
            </AlertDescription>
          </Alert>
        ) : null}
      </header>

      {version.status === 'failed' ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Extraction failed</AlertTitle>
          <AlertDescription>
            <p>{version.errorMessage?.trim() ? version.errorMessage : (messageForCode(version.errorCode) ?? 'The extraction failed.')}</p>
            {version.errorCode ? <p>Code: {version.errorCode}</p> : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {data.isCurrent && version.status === 'failed' ? (
        <div>
          <Button onClick={doRetry} disabled={retry.isPending}>
            Retry extraction
          </Button>
        </div>
      ) : null}
      {version.status === 'queued' || version.status === 'extracting' ? (
        <p className="text-sm text-muted-foreground">
          This version is {version.status === 'queued' ? 'waiting for extraction' : 'being extracted'}. The page
          updates by itself.
        </p>
      ) : null}

      {version.warnings.length > 0 ? (
        <Alert role="alert" className="border-status-pending-border bg-status-pending text-status-pending-foreground">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertTitle>Parse warnings. Review the values below carefully.</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-5">
              {version.warnings.map((w, i) => (
                <li key={`${i}-${w.code}`}>{w.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {data.isCurrent ? <UploadVersion documentId={id} onUploaded={showCurrent} /> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 font-medium">Values</h3>
          {values.length === 0 ? (
            <p className="text-sm text-muted-foreground">No extracted values for this version.</p>
          ) : (
            <ul aria-label="Values" className="grid gap-2">
              {values.map((v) => (
                <ValueItem
                  key={v.id}
                  documentId={id}
                  value={v}
                  selected={v.id === selectedId}
                  onSelect={() => setSelectedId(v.id === selectedId ? null : v.id)}
                  reviewMode={reviewMode}
                />
              ))}
            </ul>
          )}
        </div>
        <ParsedTextPanel
          text={version.parsedText}
          start={selected?.evidenceStart ?? null}
          end={selected?.evidenceEnd ?? null}
        />
      </div>
    </section>
  );
}
