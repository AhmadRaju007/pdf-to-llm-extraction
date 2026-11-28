import type { ReactNode } from 'react';
import type { DocumentDetail } from '@lomi/core';
import { summaryLine } from '@/components/SummaryLine';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { LiveStatusBadge } from './LiveStatusBadge';
import { TruncatedText } from './TruncatedText';
import { UploadVersionDialog } from './UploadVersionDialog';

interface Props {
  data: DocumentDetail;
  /** The "Queue" button on tablet. */
  leading?: ReactNode;
  onSelectVersion: (version: string) => void;
  onUploaded: () => void;
}

function VersionSelect({ data, onSelectVersion }: Pick<Props, 'data' | 'onSelectVersion'>) {
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="version-select" className="text-xs text-muted-foreground">
        View version
      </Label>
      <Select value={String(data.version.version)} onValueChange={onSelectVersion}>
        <SelectTrigger id="version-select" className="w-48 data-[size=default]:h-11 lg:data-[size=default]:h-8">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {data.versions.map((version) => (
            <SelectItem key={version.version} value={String(version.version)}>
              v{version.version}
              {version.version === data.currentVersion ? ' (current)' : ''} - {version.status}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Identity strip: id, version, status, version switch, upload; then the title and the summary line. */
export function DocumentHeader({ data, leading, onSelectVersion, onUploaded }: Props) {
  const { version } = data;
  return (
    <header className="border-b border-border bg-card px-4 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {leading}
        <div className="flex min-w-0 items-center gap-2 font-mono text-xs">
          <TruncatedText text={data.id} className="max-w-56 text-muted-foreground" />
          <span className="tabular-nums">v{version.version}</span>
        </div>
        <LiveStatusBadge status={version.status} />
        <span className="text-xs text-muted-foreground">{DOCUMENT_TYPE_LABELS[data.type]}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <VersionSelect data={data} onSelectVersion={onSelectVersion} />
          {data.isCurrent ? <UploadVersionDialog documentId={data.id} onUploaded={onUploaded} /> : null}
        </div>
      </div>
      <h1 className="mt-1 font-heading text-xl font-semibold break-words">{data.title}</h1>
      {version.status === 'extracted' ? (
        <p className="mt-0.5 font-mono text-xs break-words text-muted-foreground">{summaryLine(data.summary)}</p>
      ) : null}
    </header>
  );
}
