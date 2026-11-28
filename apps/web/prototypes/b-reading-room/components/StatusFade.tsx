import { StatusBadge } from '@/components/StatusBadge';

/** The status badge. It is keyed by status, so a change remounts it and it fades in over 150 ms. */
export function StatusFade({ status }: { status: string }) {
  return <StatusBadge key={status} status={status} className="animate-in duration-150 fade-in-0" />;
}
