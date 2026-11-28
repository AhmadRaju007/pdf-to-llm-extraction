import { TriangleAlertIcon } from 'lucide-react';

export function WarningsMarker() {
  return (
    <span
      className="inline-flex items-center gap-1 text-sm text-status-pending-foreground"
      title="This document has parse warnings"
    >
      <TriangleAlertIcon className="size-4" aria-hidden="true" />
      <span>Has warnings</span>
    </span>
  );
}
