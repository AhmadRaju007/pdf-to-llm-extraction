import type { DocumentDetail } from '@lomi/core';
import { Link } from 'react-router';
import { summaryLine } from '@/components/SummaryLine';
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { TOUCH_SELECT, TOUCH_TEXT_BUTTON } from '../lib/touch';
import { cn } from '@/lib/utils';
import { StatusFade } from './StatusFade';
import { UploadVersionDialog } from './UploadVersionDialog';

interface DetailHeaderProps {
  data: DocumentDetail;
  onSelectVersion: (version: string) => void;
  onUploaded: () => void;
}

function TitleBreadcrumb({ title }: { title: string }) {
  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link to="/" className={cn('inline-flex items-center', TOUCH_TEXT_BUTTON)}>
              Documents
            </Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem className="min-w-0">
          <Tooltip>
            <TooltipTrigger asChild>
              <BreadcrumbPage className="block max-w-56 truncate md:max-w-md">{title}</BreadcrumbPage>
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start">
              {title}
            </TooltipContent>
          </Tooltip>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}

function VersionSelect({ data, onSelectVersion }: Pick<DetailHeaderProps, 'data' | 'onSelectVersion'>) {
  return (
    <div>
      <Label htmlFor="version-select" className="sr-only">
        View version
      </Label>
      <Select value={String(data.version.version)} onValueChange={onSelectVersion}>
        <SelectTrigger id="version-select" className={cn('w-full font-mono sm:w-64', TOUCH_SELECT)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {data.versions.map((version) => (
            <SelectItem key={version.version} value={String(version.version)} className="min-h-11 lg:min-h-0">
              v{version.version}
              {version.version === data.currentVersion ? ' (current)' : ''} - {version.status}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Breadcrumb, the title, one quiet line about the extraction, and the version controls. */
export function DetailHeader({ data, onSelectVersion, onUploaded }: DetailHeaderProps) {
  const { version } = data;
  return (
    <header className="grid gap-4">
      <TitleBreadcrumb title={data.title} />
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="grid min-w-0 flex-1 gap-2 md:basis-96">
          <h1 className="font-heading text-3xl font-medium tracking-tight break-words text-balance">{data.title}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <span>{DOCUMENT_TYPE_LABELS[data.type]}</span>
            <StatusFade status={version.status} />
            <span className="font-mono tabular-nums">
              v{version.version}
              {data.isCurrent ? ' (current)' : ''}
            </span>
          </div>
          {version.status === 'extracted' ? (
            <p className="text-sm text-muted-foreground">Extracted. {summaryLine(data.summary)}</p>
          ) : null}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <VersionSelect data={data} onSelectVersion={onSelectVersion} />
          {data.isCurrent ? <UploadVersionDialog documentId={data.id} onUploaded={() => onUploaded()} /> : null}
        </div>
      </div>
    </header>
  );
}
