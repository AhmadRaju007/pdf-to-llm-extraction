import { StatusBadge } from '@/components/StatusBadge';
import { cn } from '@/lib/utils';
import { useStatusFlash } from '../hooks/use-status-flash';

/** The status badge, with its background flashing for 150 ms when the status changes. */
export function LiveStatusBadge({ status, className }: { status: string; className?: string }) {
  const flashing = useStatusFlash(status);
  return (
    <StatusBadge
      status={status}
      className={cn(className, flashing && 'border-primary bg-primary text-primary-foreground')}
    />
  );
}
