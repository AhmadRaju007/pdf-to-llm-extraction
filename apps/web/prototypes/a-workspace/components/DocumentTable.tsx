import type { DocumentListItem } from '@lomi/core';
import { Link, useNavigate } from 'react-router';
import { StatusBadge } from '@/components/StatusBadge';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { failureText } from '../lib/failure-text';
import { ReviewSummary } from './ReviewCell';
import { TitleTooltip } from './TitleTooltip';
import { WarningsMarker } from './WarningsMarker';

const HEADERS = ['Title', 'Type', 'Status', 'Version', 'Review', 'Warnings'] as const;

function DocumentTableRow({ item }: { item: DocumentListItem }) {
  const navigate = useNavigate();
  const detailPath = `/documents/${item.id}`;
  const failure = item.status === 'failed' ? failureText(item) : null;

  // The whole row is clickable; a click on the title link is left to the link itself.
  function openRow(event: React.MouseEvent) {
    if ((event.target as Element).closest('a')) return;
    void navigate(detailPath);
  }

  return (
    <TableRow className="h-12 cursor-pointer" onClick={openRow}>
      <TableCell className="w-1/2 min-w-0 px-3 py-0 whitespace-normal">
        <TitleTooltip title={item.title}>
          <Link to={detailPath} className="block py-3 font-medium text-foreground hover:underline">
            <span className="line-clamp-2 wrap-anywhere">{item.title}</span>
          </Link>
        </TitleTooltip>
      </TableCell>
      <TableCell className="px-3">{DOCUMENT_TYPE_LABELS[item.type]}</TableCell>
      <TableCell className="min-w-44 px-3 py-2 whitespace-normal">
        <StatusBadge status={item.status} />
        {failure ? <p className="mt-1 max-w-64 text-xs text-muted-foreground">{failure}</p> : null}
      </TableCell>
      <TableCell className="px-3 font-mono tabular-nums">v{item.currentVersion}</TableCell>
      <TableCell className="px-3">
        <ReviewSummary item={item} />
      </TableCell>
      <TableCell className="px-3">{item.hasWarnings ? <WarningsMarker /> : null}</TableCell>
    </TableRow>
  );
}

export function DocumentTable({ items }: { items: readonly DocumentListItem[] }) {
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {HEADERS.map((header) => (
              <TableHead key={header} className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <DocumentTableRow key={item.id} item={item} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const SKELETON_ROWS = ['one', 'two', 'three', 'four', 'five'] as const;

export function DocumentTableSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10" aria-busy="true" aria-label="Loading documents">
      <div className="flex h-10 items-center gap-6 border-b px-3">
        {HEADERS.map((header) => (
          <Skeleton key={header} className="h-3 w-16" />
        ))}
      </div>
      {SKELETON_ROWS.map((row) => (
        <div key={row} className="flex h-12 items-center gap-6 border-b px-3 last:border-0">
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-4 w-8" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}
