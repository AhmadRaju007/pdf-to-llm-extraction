import { TriangleAlertIcon } from 'lucide-react';
import type { DocumentDetail } from '@lomi/core';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { messageForCode } from '@/lib/errors';
import { isInFlight } from '@/lib/polling';

interface Props {
  data: DocumentDetail;
  retrying: boolean;
  onShowCurrent: () => void;
  onRetry: () => void;
}

function OlderVersionAlert({ onShowCurrent }: { onShowCurrent: () => void }) {
  return (
    <Alert className="py-1.5">
      <AlertDescription className="text-foreground">
        You are viewing an older version (read-only).{' '}
        <Button variant="link" className="h-auto p-0 max-lg:h-11" onClick={onShowCurrent}>
          Go to the current version
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function FailedAlert({ data, retrying, onRetry }: Pick<Props, 'data' | 'retrying' | 'onRetry'>) {
  const { version } = data;
  const message = version.errorMessage?.trim() ? version.errorMessage : (messageForCode(version.errorCode) ?? 'The extraction failed.');
  return (
    <Alert variant="destructive" role="alert" className="py-1.5">
      <AlertTitle>Extraction failed</AlertTitle>
      <AlertDescription className="grid gap-1 text-destructive">
        <p>{message}</p>
        {version.errorCode ? <p className="font-mono text-xs">Code: {version.errorCode}</p> : null}
        {data.isCurrent ? (
          <div>
            <Button size="sm" variant="outline" className="max-lg:h-11" onClick={onRetry} disabled={retrying}>
              Retry extraction
            </Button>
          </div>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function InFlightAlert({ status }: { status: string }) {
  return (
    <Alert className="py-1.5">
      <AlertDescription className="flex items-center gap-2 text-foreground">
        <span>
          This version is {status === 'queued' ? 'waiting for extraction' : 'being extracted'}. The page updates by itself.
        </span>
        <span aria-hidden="true" className="console-cursor" />
      </AlertDescription>
    </Alert>
  );
}

function WarningsAlert({ warnings }: { warnings: DocumentDetail['version']['warnings'] }) {
  return (
    <Alert role="alert" className="border-status-pending-border bg-status-pending py-1.5 text-status-pending-foreground">
      <TriangleAlertIcon aria-hidden="true" />
      <AlertTitle>Parse warnings. Review the values below carefully.</AlertTitle>
      <AlertDescription className="text-status-pending-foreground">
        <ul className="list-disc pl-5">
          {warnings.map((warning, index) => (
            <li key={`${index}-${warning.code}`}>{warning.message}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** Compact alerts under the header: older version, failed, waiting or running, parse warnings. */
export function DetailAlerts({ data, retrying, onShowCurrent, onRetry }: Props) {
  const { version } = data;
  const hasAlerts = !data.isCurrent || version.status === 'failed' || isInFlight(version.status) || version.warnings.length > 0;
  if (!hasAlerts) return null;
  return (
    <div className="grid max-h-48 shrink-0 gap-2 overflow-y-auto border-b border-border bg-background px-4 py-2 lg:max-h-40">
      {data.isCurrent ? null : <OlderVersionAlert onShowCurrent={onShowCurrent} />}
      {version.status === 'failed' ? <FailedAlert data={data} retrying={retrying} onRetry={onRetry} /> : null}
      {isInFlight(version.status) ? <InFlightAlert status={version.status} /> : null}
      {version.warnings.length > 0 ? <WarningsAlert warnings={version.warnings} /> : null}
    </div>
  );
}
