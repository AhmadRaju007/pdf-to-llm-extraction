import { TriangleAlertIcon } from 'lucide-react';
import type { DocumentListItem } from '@lomi/core';
import { Link } from 'react-router';
import { StatusBadge } from '@/components/StatusBadge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { failureText } from '../lib/documents';
import { ReviewProgress } from './ReviewProgress';

function WarningsCell({ hasWarnings }: { hasWarnings: boolean }) {
  if (!hasWarnings) return null;
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <TriangleAlertIcon className="size-4 text-status-pending-foreground" aria-hidden="true" />
      <span>Has warnings</span>
    </span>
  );
}

function TitleLink({ item }: { item: DocumentListItem }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          to={`/documents/${item.id}`}
          className="flex min-h-11 items-center font-heading text-base font-medium break-words hover:text-primary hover:underline"
        >
          <span className="line-clamp-2">{item.title}</span>
        </Link>
      </TooltipTrigger>
      <TooltipContent side="top" align="start">
        {item.title}
      </TooltipContent>
    </Tooltip>
  );
}

function StatusCell({ item }: { item: DocumentListItem }) {
  const message = item.status === 'failed' ? failureText(item) : null;
  return (
    <div className="grid justify-items-start gap-1">
      <StatusBadge status={item.status} />
      {message ? <p className="max-w-xs text-xs whitespace-normal text-muted-foreground">{message}</p> : null}
    </div>
  );
}

/** md and up: a roomy reading list. Rows are 56 px at least, and titles wrap to two lines. */
export function DocumentsTable({ items }: { items: readonly DocumentListItem[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="w-2/5 px-3 text-muted-foreground">Title</TableHead>
          <TableHead className="px-3 text-muted-foreground">Type</TableHead>
          <TableHead className="px-3 text-muted-foreground">Status</TableHead>
          <TableHead className="px-3 text-muted-foreground">Version</TableHead>
          <TableHead className="px-3 text-muted-foreground">Review progress</TableHead>
          <TableHead className="px-3 text-muted-foreground">Warnings</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={item.id} className="h-14">
            <TableCell className="px-3 py-3 whitespace-normal">
              <TitleLink item={item} />
            </TableCell>
            <TableCell className="px-3 py-3 whitespace-normal">{DOCUMENT_TYPE_LABELS[item.type]}</TableCell>
            <TableCell className="px-3 py-3 whitespace-normal">
              <StatusCell item={item} />
            </TableCell>
            <TableCell className="px-3 py-3 font-mono tabular-nums">v{item.currentVersion}</TableCell>
            <TableCell className="px-3 py-3">
              <ReviewProgress item={item} />
            </TableCell>
            <TableCell className="px-3 py-3">
              <WarningsCell hasWarnings={item.hasWarnings} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
