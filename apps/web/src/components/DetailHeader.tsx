import { UploadIcon } from 'lucide-react';
import type { DocumentDetail } from '@lomi/core';
import { summaryLine } from '@/components/SummaryLine';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { TOUCH_BUTTON, TOUCH_SELECT } from '@/lib/touch';
import { cn } from '@/lib/utils';
import { StatusChip } from '@/components/StatusChip';

interface Props {
  data: DocumentDetail;
  onSelectVersion: (version: string) => void;
  onUploadVersion: () => void;
}

function VersionSelect({ data, onSelectVersion }: Pick<Props, 'data' | 'onSelectVersion'>) {
  return (
    <div className="flex items-center">
      <Label htmlFor="version-select" className="sr-only">
        View version
      </Label>
      <Select value={String(data.version.version)} onValueChange={onSelectVersion}>
        <SelectTrigger id="version-select" className={cn('w-full min-w-48 sm:w-56', TOUCH_SELECT)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {data.versions.map((version) => (
            <SelectItem key={version.version} value={String(version.version)} className="min-h-11 font-mono lg:min-h-0">
              v{version.version}
              {version.version === data.currentVersion ? ' (current)' : ''} - {version.status}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function DetailHeader({ data, onSelectVersion, onUploadVersion }: Props) {
  const extracted = data.version.status === 'extracted';
  return (
    <header className="grid gap-2">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{DOCUMENT_TYPE_LABELS[data.type]}</p>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <h1 className="min-w-0 flex-1 basis-72 font-heading text-2xl font-semibold wrap-anywhere">{data.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip status={data.version.status} />
          <VersionSelect data={data} onSelectVersion={onSelectVersion} />
          {data.isCurrent ? (
            <Button className={TOUCH_BUTTON} onClick={onUploadVersion}>
              <UploadIcon aria-hidden="true" /> Upload new version
            </Button>
          ) : null}
        </div>
      </div>
      {extracted ? <p className="text-sm text-muted-foreground tabular-nums">{summaryLine(data.summary)}</p> : null}
    </header>
  );
}
