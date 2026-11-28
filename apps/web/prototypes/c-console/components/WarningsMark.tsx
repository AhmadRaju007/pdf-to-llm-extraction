import { TriangleAlertIcon } from 'lucide-react';

export function WarningsMark() {
  return (
    <span className="inline-flex items-center gap-1 text-xs" title="This document has parse warnings">
      <TriangleAlertIcon className="size-4 text-status-pending-foreground" aria-hidden="true" />
      <span>Has warnings</span>
    </span>
  );
}
