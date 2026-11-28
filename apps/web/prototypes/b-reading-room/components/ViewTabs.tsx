import { useQuery } from '@tanstack/react-query';
import type { DocumentListItem } from '@lomi/core';
import { Link, useLocation, useSearchParams } from 'react-router';
import { documentsKey } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { countsByView, parseView, VIEWS, type ViewDefinition, type ViewId } from '../lib/views';

/** Counts for the top bar. They read the list that is already cached, so a page makes no extra request. */
export function useViewCounts(): Record<ViewId, number> | null {
  const { data } = useQuery<DocumentListItem[]>({ queryKey: documentsKey, enabled: false });
  return data ? countsByView(data) : null;
}

/** The view that is open, or null away from the list page. */
export function useActiveView(): ViewId | null {
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  if (pathname !== '/') return null;
  return parseView(searchParams.get('filter'));
}

const COUNT_CLASS: Record<ViewId, string> = {
  all: 'text-muted-foreground',
  review: 'text-destructive',
  active: 'text-muted-foreground',
  failed: 'text-destructive',
};

export function ViewCount({ view, counts }: { view: ViewDefinition; counts: Record<ViewId, number> | null }) {
  if (!counts || view.id === 'all') return null;
  return <span className={cn('tabular-nums', COUNT_CLASS[view.id])}>{counts[view.id]}</span>;
}

/** The four views as quiet text tabs. The open one is primary with a 2 px underline. */
export function ViewTabs() {
  const counts = useViewCounts();
  const activeView = useActiveView();
  return (
    <nav aria-label="Views" className="flex h-full items-stretch gap-1">
      {VIEWS.map((view) => {
        const isActive = view.id === activeView;
        return (
          <Link
            key={view.id}
            to={view.to}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'relative inline-flex items-center gap-1.5 px-3 text-sm font-medium transition-colors',
              isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              isActive && 'after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-primary',
            )}
          >
            {view.label}
            <ViewCount view={view} counts={counts} />
          </Link>
        );
      })}
    </nav>
  );
}
