import { Skeleton } from '@/components/ui/skeleton';
import { TABLE_HEADERS } from '@/components/DocumentTable';

const SKELETON_ROWS = ['one', 'two', 'three', 'four', 'five'] as const;
const SKELETON_CARDS = ['one', 'two', 'three', 'four'] as const;

export function DocumentTableSkeleton() {
  return (
    <div
      className="overflow-hidden rounded-xl border border-border bg-card"
      aria-busy="true"
      aria-label="Loading documents"
    >
      <div className="flex h-10 items-center gap-6 border-b px-3">
        {TABLE_HEADERS.map((header) => (
          <Skeleton key={header} className="h-3 w-16" />
        ))}
      </div>
      {SKELETON_ROWS.map((row) => (
        <div key={row} className="flex h-12 items-center gap-6 border-b px-3 last:border-0">
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-5 w-20 rounded-sm" />
          <Skeleton className="h-4 w-8" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

export function DocumentCardsSkeleton() {
  return (
    <div className="grid gap-3" aria-busy="true" aria-label="Loading documents">
      {SKELETON_CARDS.map((card) => (
        <Skeleton key={card} className="h-28 rounded-xl" />
      ))}
    </div>
  );
}

export function DocumentsSkeleton({ isMd }: { isMd: boolean }) {
  return isMd ? <DocumentTableSkeleton /> : <DocumentCardsSkeleton />;
}
