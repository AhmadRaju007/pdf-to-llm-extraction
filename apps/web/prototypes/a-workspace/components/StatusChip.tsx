import { useEffect, useRef } from 'react';
import { StatusBadge } from '@/components/StatusBadge';
import { cn } from '@/lib/utils';

/** The status badge. When the status changes it does a short fade and scale (disabled for reduced motion). */
export function StatusChip({ status }: { status: string }) {
  const previousStatus = useRef(status);
  const changed = previousStatus.current !== status;
  useEffect(() => {
    previousStatus.current = status;
  }, [status]);

  return (
    <span key={status} className={cn('inline-flex', changed && 'animate-in duration-150 fade-in-0 zoom-in-90 motion-reduce:animate-none')}>
      <StatusBadge status={status} />
    </span>
  );
}
