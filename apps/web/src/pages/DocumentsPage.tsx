import { TriangleAlertIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { StatusBadge } from '@/components/StatusBadge';
import { UploadDocument } from '@/components/UploadDocument';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { describeError, messageForCode } from '@/lib/errors';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { FILTER_PARAM, matchesFilter, parseFilter } from '@/lib/filters';
import { navItemFor } from '@/lib/nav-items';
import { useDocuments } from '@/lib/queries';

/** The version's own failure message (more specific than the per-code text), else the text for its code. */
const failureText = (d: { errorCode: string | null; errorMessage: string | null }): string | null =>
  d.errorMessage?.trim() ? d.errorMessage : messageForCode(d.errorCode);

export function DocumentsPage() {
  const { data, error, isPending } = useDocuments();
  const [searchParams] = useSearchParams();
  const filter = parseFilter(searchParams.get(FILTER_PARAM));
  const documents = data?.filter((document) => matchesFilter(document, filter));

  return (
    <section className="grid gap-4">
      <h2 className="text-lg font-medium">{navItemFor(filter).heading}</h2>
      <UploadDocument />
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{describeError(error)}</AlertDescription>
        </Alert>
      ) : null}
      {isPending && !error ? <Skeleton className="h-24 w-full" /> : null}
      {data && documents ? (
        data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No documents yet. Upload a PDF to get started.</p>
        ) : documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No documents match this view.{' '}
            <Link to="/" className="underline">
              All documents
            </Link>
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead className="hidden sm:table-cell">Type</TableHead>
                <TableHead className="hidden sm:table-cell">Status</TableHead>
                <TableHead className="hidden sm:table-cell">Version</TableHead>
                <TableHead className="hidden sm:table-cell">Review</TableHead>
                <TableHead className="hidden sm:table-cell">Warnings</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {documents.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="whitespace-normal break-words sm:whitespace-nowrap">
                    <Link to={`/documents/${d.id}`} className="font-medium underline">
                      {d.title}
                    </Link>
                    <div className="mt-1 grid gap-1 text-sm whitespace-normal sm:hidden">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={d.status} />
                        <span className="font-mono tabular-nums">v{d.currentVersion}</span>
                        <span className="text-muted-foreground">{DOCUMENT_TYPE_LABELS[d.type]}</span>
                      </div>
                      {d.status === 'failed' && failureText(d) ? (
                        <p className="text-xs whitespace-normal text-muted-foreground">{failureText(d)}</p>
                      ) : null}
                      <p className="tabular-nums">{d.status === 'extracted' ? `${d.needsReview} need review` : '-'}</p>
                      {d.hasWarnings ? (
                        <span className="inline-flex items-center gap-1">
                          <TriangleAlertIcon className="size-4 text-status-pending-foreground" aria-hidden="true" />
                          <span>Has warnings</span>
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{DOCUMENT_TYPE_LABELS[d.type]}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <StatusBadge status={d.status} />
                    {d.status === 'failed' && failureText(d) ? (
                      <p className="text-xs whitespace-normal text-muted-foreground">{failureText(d)}</p>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden font-mono tabular-nums sm:table-cell">v{d.currentVersion}</TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">{d.status === 'extracted' ? `${d.needsReview} need review` : '-'}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {d.hasWarnings ? (
                      <span className="inline-flex items-center gap-1 text-sm" title="This document has parse warnings">
                        <TriangleAlertIcon className="size-4 text-status-pending-foreground" aria-hidden="true" />
                        <span>Has warnings</span>
                      </span>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      ) : null}
    </section>
  );
}
