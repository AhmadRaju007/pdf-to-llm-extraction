import { Badge } from '@/components/ui/badge';
import { statusLabel } from '@/lib/labels';

const VARIANT: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  extracted: 'default',
  failed: 'destructive',
  queued: 'secondary',
  extracting: 'secondary',
  superseded: 'outline',
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge variant={VARIANT[status] ?? 'outline'}>{statusLabel(status)}</Badge>;
}
