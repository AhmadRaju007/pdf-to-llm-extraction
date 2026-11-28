import type { DocumentListItem } from '@lomi/core';
import { Link } from 'react-router';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { failureText } from '../lib/failure-text';
import { documentHref, type QueueViewId } from '../lib/queue-views';
import { LiveStatusBadge } from './LiveStatusBadge';
import { NeedsReviewCount } from './NeedsReviewCount';
import { WarningsMark } from './WarningsMark';

function DocumentCard({ document, view }: { document: DocumentListItem; view: QueueViewId }) {
  const message = document.status === 'failed' ? failureText(document) : null;
  return (
    <li>
      <Link
        to={documentHref(document.id, view)}
        className="grid min-h-11 gap-2 rounded-lg border border-border bg-card p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="font-medium break-words">{document.title}</span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <LiveStatusBadge status={document.status} />
          <span className="font-mono text-xs tabular-nums">v{document.currentVersion}</span>
          <span className="text-xs text-muted-foreground">{DOCUMENT_TYPE_LABELS[document.type]}</span>
        </span>
        {message ? <span className="text-xs text-muted-foreground">{message}</span> : null}
        <span className="flex flex-wrap items-center justify-between gap-2">
          <NeedsReviewCount document={document} />
          {document.hasWarnings ? <WarningsMark /> : null}
        </span>
      </Link>
    </li>
  );
}

/** Phone: the queue as full-width cards. */
export function PhoneDocumentList({ documents, view }: { documents: readonly DocumentListItem[]; view: QueueViewId }) {
  return (
    <ul aria-label="Documents" className="grid gap-3">
      {documents.map((document) => (
        <DocumentCard key={document.id} document={document} view={view} />
      ))}
    </ul>
  );
}
