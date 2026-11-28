import { CircleAlertIcon, InfoIcon, TriangleAlertIcon } from 'lucide-react';
import type { DocumentDetail } from '@lomi/core';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { failureText } from '../lib/failure-text';
import { TOUCH_BUTTON } from '../lib/touch';

interface Props {
  data: DocumentDetail;
  isRetrying: boolean;
  onShowCurrent: () => void;
  onRetry: () => void;
}

function OlderVersionAlert({ onShowCurrent }: { onShowCurrent: () => void }) {
  return (
    <Alert role="status">
      <InfoIcon aria-hidden="true" />
      <AlertDescription className="flex flex-wrap items-center gap-x-3 gap-y-2 text-foreground">
        <span>You are viewing an older version (read-only).</span>
        <Button variant="outline" className={TOUCH_BUTTON} onClick={onShowCurrent}>
          Go to the current version
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function FailedAlert({ data, isRetrying, onRetry }: Pick<Props, 'data' | 'isRetrying' | 'onRetry'>) {
  const { version } = data;
  return (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden="true" />
      <AlertTitle>Extraction failed</AlertTitle>
      <AlertDescription className="grid gap-2">
        <p>{failureText(version) ?? 'The extraction failed.'}</p>
        {version.errorCode ? <p className="font-mono text-xs">Code: {version.errorCode}</p> : null}
        {data.isCurrent ? (
          <div>
            <Button variant="outline" className={`${TOUCH_BUTTON} text-foreground`} onClick={onRetry} disabled={isRetrying}>
              Retry extraction
            </Button>
          </div>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function InFlightAlert({ status }: { status: 'queued' | 'extracting' }) {
  const phrase = status === 'queued' ? 'waiting for extraction' : 'being extracted';
  return (
    <Alert role="status">
      <AlertDescription className="flex items-center gap-2 text-foreground">
        <span className="size-2 shrink-0 animate-pulse rounded-full bg-status-extracting-foreground motion-reduce:animate-none" aria-hidden="true" />
        <span>This version is {phrase}. The page updates by itself.</span>
      </AlertDescription>
    </Alert>
  );
}

function WarningsAlert({ warnings }: { warnings: DocumentDetail['version']['warnings'] }) {
  return (
    <Alert role="alert" className="border-status-pending-border bg-status-pending text-status-pending-foreground">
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

export function DetailAlerts({ data, isRetrying, onShowCurrent, onRetry }: Props) {
  const { status, warnings } = data.version;
  const inFlight = status === 'queued' || status === 'extracting';
  return (
    <div className="grid gap-2 empty:hidden">
      {data.isCurrent ? null : <OlderVersionAlert onShowCurrent={onShowCurrent} />}
      {status === 'failed' ? <FailedAlert data={data} isRetrying={isRetrying} onRetry={onRetry} /> : null}
      {inFlight ? <InFlightAlert status={status} /> : null}
      {warnings.length > 0 ? <WarningsAlert warnings={warnings} /> : null}
    </div>
  );
}
