import { TriangleAlertIcon } from 'lucide-react';
import type { DocumentDetail } from '@lomi/core';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { messageForCode } from '@/lib/errors';
import { TOUCH_BUTTON, TOUCH_TEXT_BUTTON } from '../lib/touch';
import { cn } from '@/lib/utils';

interface DetailNoticesProps {
  data: DocumentDetail;
  onShowCurrent: () => void;
  onRetry: () => void;
  isRetrying: boolean;
}

function OlderVersionNotice({ onShowCurrent }: { onShowCurrent: () => void }) {
  return (
    <Alert role="status">
      <AlertDescription>
        You are viewing an older version (read-only).{' '}
        <button
          type="button"
          className={cn('inline-flex items-center text-primary underline underline-offset-4', TOUCH_TEXT_BUTTON)}
          onClick={onShowCurrent}
        >
          Go to the current version
        </button>
      </AlertDescription>
    </Alert>
  );
}

function FailedNotice({ data, onRetry, isRetrying }: Omit<DetailNoticesProps, 'onShowCurrent'>) {
  const { version } = data;
  const message = version.errorMessage?.trim()
    ? version.errorMessage
    : (messageForCode(version.errorCode) ?? 'The extraction failed.');
  return (
    <Alert variant="destructive" role="alert">
      <AlertTitle>Extraction failed</AlertTitle>
      <AlertDescription className="grid justify-items-start gap-2">
        <p>{message}</p>
        {version.errorCode ? (
          <p>
            Code: <span className="font-mono">{version.errorCode}</span>
          </p>
        ) : null}
        {data.isCurrent ? (
          <Button variant="outline" className={TOUCH_BUTTON} onClick={onRetry} disabled={isRetrying}>
            Retry extraction
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function InFlightNotice({ status }: { status: string }) {
  const phrase = status === 'queued' ? 'waiting for extraction' : 'being extracted';
  return (
    <Alert role="status">
      <AlertDescription className="flex items-center gap-2">
        <span aria-hidden="true" className="size-2 shrink-0 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />
        <span>This version is {phrase}. The page updates by itself.</span>
      </AlertDescription>
    </Alert>
  );
}

function WarningsNotice({ warnings }: { warnings: DocumentDetail['version']['warnings'] }) {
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

/** Inline notices above the page. */
export function DetailNotices({ data, onShowCurrent, onRetry, isRetrying }: DetailNoticesProps) {
  const { version } = data;
  const isInFlight = version.status === 'queued' || version.status === 'extracting';
  return (
    <>
      {data.isCurrent ? null : <OlderVersionNotice onShowCurrent={onShowCurrent} />}
      {version.status === 'failed' ? <FailedNotice data={data} onRetry={onRetry} isRetrying={isRetrying} /> : null}
      {isInFlight ? <InFlightNotice status={version.status} /> : null}
      {version.warnings.length > 0 ? <WarningsNotice warnings={version.warnings} /> : null}
    </>
  );
}
