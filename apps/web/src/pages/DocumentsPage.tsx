import { TriangleAlertIcon } from 'lucide-react';
import { Link } from 'react-router';
import { StatusBadge } from '@/components/StatusBadge';
import { UploadDocument } from '@/components/UploadDocument';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { describeError, messageForCode } from '@/lib/errors';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { useDocuments } from '@/lib/queries';

export function DocumentsPage() {
  const { data, error, isPending } = useDocuments();

  return (
    <section className="grid gap-4">
      <h2 className="text-lg font-medium">Documents</h2>
      <UploadDocument />
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{describeError(error)}</AlertDescription>
        </Alert>
      ) : null}
      {isPending && !error ? <Skeleton className="h-24 w-full" /> : null}
      {data ? (
        data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No documents yet. Upload a PDF to get started.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Version</TableHead>
                <TableHead>Review</TableHead>
                <TableHead>Warnings</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>
                    <Link to={`/documents/${d.id}`} className="font-medium underline">
                      {d.title}
                    </Link>
                  </TableCell>
                  <TableCell>{DOCUMENT_TYPE_LABELS[d.type]}</TableCell>
                  <TableCell>
                    <StatusBadge status={d.status} />
                    {d.status === 'failed' && messageForCode(d.errorCode) ? (
                      <p className="text-xs text-muted-foreground">{messageForCode(d.errorCode)}</p>
                    ) : null}
                  </TableCell>
                  <TableCell>v{d.currentVersion}</TableCell>
                  <TableCell>{d.status === 'extracted' ? `${d.needsReview} need review` : '-'}</TableCell>
                  <TableCell>
                    {d.hasWarnings ? (
                      <span className="inline-flex items-center gap-1 text-sm" title="This document has parse warnings">
                        <TriangleAlertIcon className="size-4" aria-hidden="true" />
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
