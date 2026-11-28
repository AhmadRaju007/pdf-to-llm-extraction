import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface Props {
  count: number;
  tone: 'alert' | 'neutral';
  /** The label the count belongs to, for screen readers. */
  label: string;
  className?: string;
}

/** A small count: red for things that need attention, quiet for the rest. Hidden when the count is zero and neutral. */
export function CountBadge({ count, tone, label, className }: Props) {
  if (count === 0 && tone === 'alert') return null;
  const toneClasses =
    tone === 'alert'
      ? 'bg-destructive text-destructive-foreground'
      : 'bg-sidebar-accent text-sidebar-accent-foreground';
  return (
    <Badge
      className={cn('h-5 min-w-5 justify-center rounded-full px-1.5 tabular-nums', toneClasses, className)}
      aria-label={`${count} ${label}`}
    >
      {count}
    </Badge>
  );
}
