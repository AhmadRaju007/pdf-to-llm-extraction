import { Skeleton } from '@/components/ui/skeleton';

export function DetailSkeleton() {
  return (
    <section className="grid gap-4 lg:h-full lg:grid-rows-[auto_minmax(0,1fr)]" aria-busy="true" aria-label="Loading document">
      <div className="grid gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
      </div>
      <div className="grid min-h-96 gap-4 lg:min-h-0 lg:grid-cols-[45fr_55fr]">
        <Skeleton className="h-96 rounded-xl lg:h-full" />
        <Skeleton className="hidden rounded-xl lg:block lg:h-full" />
      </div>
    </section>
  );
}
