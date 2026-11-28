import { useRef, useState } from 'react';
import type { DocumentListItem } from '@lomi/core';
import { Link, useNavigate } from 'react-router';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { useShortcuts } from '../hooks/use-shortcuts';
import { failureText } from '../lib/failure-text';
import { documentHref, type QueueViewId } from '../lib/queue-views';
import { LiveStatusBadge } from './LiveStatusBadge';
import { NeedsReviewCount } from './NeedsReviewCount';
import { WarningsMark } from './WarningsMark';

function TitleLink({ document, view }: { document: DocumentListItem; view: QueueViewId }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          to={documentHref(document.id, view)}
          onClick={(event) => event.stopPropagation()}
          className="line-clamp-2 min-h-11 content-center font-medium break-words hover:underline lg:min-h-0"
        >
          {document.title}
        </Link>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-sm break-words">
        {document.title}
      </TooltipContent>
    </Tooltip>
  );
}

function StatusCell({ document }: { document: DocumentListItem }) {
  const message = document.status === 'failed' ? failureText(document) : null;
  return (
    <div className="grid gap-0.5">
      <LiveStatusBadge status={document.status} />
      {message ? <p className="max-w-xs text-xs whitespace-normal text-muted-foreground">{message}</p> : null}
    </div>
  );
}

const CELL = 'px-3 py-1.5 align-middle whitespace-normal';

/** The documents of the open view as a compact table; j and k move the cursor, Enter opens. */
export function DocumentsTable({ documents, view }: { documents: readonly DocumentListItem[]; view: QueueViewId }) {
  const navigate = useNavigate();
  const [cursor, setCursor] = useState(0);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const cursorIndex = Math.min(cursor, Math.max(documents.length - 1, 0));

  function moveCursor(step: 1 | -1) {
    if (documents.length === 0) return;
    const next = (cursorIndex + step + documents.length) % documents.length;
    setCursor(next);
    rowRefs.current[next]?.focus();
  }

  function openDocument(document: DocumentListItem) {
    void navigate(documentHref(document.id, view));
  }

  function handleRowKeyDown(event: React.KeyboardEvent, document: DocumentListItem) {
    if (event.target !== event.currentTarget || event.key !== 'Enter') return;
    event.preventDefault();
    openDocument(document);
  }

  useShortcuts({ j: () => moveCursor(1), k: () => moveCursor(-1) });

  return (
    <Table className="text-sm">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="h-8 px-3 font-mono text-xs tracking-wide text-muted-foreground uppercase">Title</TableHead>
          <TableHead className="h-8 px-3 font-mono text-xs tracking-wide text-muted-foreground uppercase">Type</TableHead>
          <TableHead className="h-8 px-3 font-mono text-xs tracking-wide text-muted-foreground uppercase">Status</TableHead>
          <TableHead className="h-8 px-3 font-mono text-xs tracking-wide text-muted-foreground uppercase">Version</TableHead>
          <TableHead className="h-8 px-3 font-mono text-xs tracking-wide text-muted-foreground uppercase">Review</TableHead>
          <TableHead className="h-8 px-3 font-mono text-xs tracking-wide text-muted-foreground uppercase">Warnings</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {documents.map((document, index) => (
          <TableRow
            key={document.id}
            ref={(element) => {
              rowRefs.current[index] = element;
            }}
            tabIndex={index === cursorIndex ? 0 : -1}
            data-selected={index === cursorIndex}
            onClick={() => openDocument(document)}
            onFocus={() => setCursor(index)}
            onKeyDown={(event) => handleRowKeyDown(event, document)}
            className={cn('cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', index === cursorIndex && 'bg-accent hover:bg-accent')}
          >
            <TableCell className={cn(CELL, 'max-w-md')}>
              <TitleLink document={document} view={view} />
            </TableCell>
            <TableCell className={CELL}>{DOCUMENT_TYPE_LABELS[document.type]}</TableCell>
            <TableCell className={CELL}>
              <StatusCell document={document} />
            </TableCell>
            <TableCell className={cn(CELL, 'font-mono whitespace-nowrap tabular-nums')}>v{document.currentVersion}</TableCell>
            <TableCell className={cn(CELL, 'whitespace-nowrap')}>
              <NeedsReviewCount document={document} />
            </TableCell>
            <TableCell className={cn(CELL, 'whitespace-nowrap')}>{document.hasWarnings ? <WarningsMark /> : null}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
