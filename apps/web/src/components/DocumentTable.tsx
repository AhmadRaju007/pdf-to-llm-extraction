import type { DocumentListItem } from '@lomi/core';
import { Link, useNavigate } from 'react-router';
import { StatusBadge } from '@/components/StatusBadge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { failureText } from '@/lib/failure-text';
import { ReviewSummary } from '@/components/ReviewCell';
import { TitleTooltip } from '@/components/TitleTooltip';
import { WarningsMarker } from '@/components/WarningsMarker';

export const TABLE_HEADERS = ['Title', 'Type', 'Status', 'Version', 'Review', 'Warnings'] as const;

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
      <TableCell className="px-3 py-2 whitespace-normal lg:min-w-44">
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
    <div className="overflow-hidden rounded-xl bg-card border border-border">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {TABLE_HEADERS.map((header) => (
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
