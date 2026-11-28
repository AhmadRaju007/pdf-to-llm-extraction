import { Badge, type StatusVariant } from '@/components/ui/badge';
import { statusLabel } from '@/lib/labels';

const STATUS_VARIANT: Record<string, StatusVariant> = {
  queued: 'queued',
  extracting: 'extracting',
  extracted: 'extracted',
  failed: 'failed',
  superseded: 'superseded',
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const variant = STATUS_VARIANT[status] ?? 'outline';
  return (
    <Badge variant={variant} className={className}>
      {statusLabel(status)}
    </Badge>
  );
}
