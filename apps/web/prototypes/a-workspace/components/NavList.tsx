import { Link, useLocation, useSearchParams } from 'react-router';
import { useDocumentCounts } from '../hooks/use-document-counts';
import { FILTER_PARAM, filterPath, parseFilter, type DocumentFilter } from '../lib/document-filters';
import { NAV_ITEMS, type NavItem } from '../lib/nav-items';
import { cn } from '@/lib/utils';
import { CountBadge } from './CountBadge';

type NavLayout = 'rail' | 'sheet';

interface Props {
  layout: NavLayout;
  onNavigate?: () => void;
}

const ITEM_BASE =
  'relative flex items-center rounded-lg text-sidebar-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring';
const ITEM_SELECTED = 'bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary hover:text-sidebar-primary-foreground';
const ITEM_LAYOUT: Record<NavLayout, string> = {
  rail: 'min-h-14 w-14 flex-col justify-center gap-1 px-1 py-1.5',
  sheet: 'min-h-11 w-full gap-3 px-3 py-2',
};

/** The filter the page currently shows, or null away from the documents list. */
function useActiveFilter(): DocumentFilter | null {
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  if (pathname !== '/') return null;
  return parseFilter(searchParams.get(FILTER_PARAM));
}

function NavLink({ item, layout, selected, count, onNavigate }: { item: NavItem; layout: NavLayout; selected: boolean; count: number | null; onNavigate?: () => void }) {
  const Icon = item.icon;
  const countBadge = count === null ? null : <CountBadge count={count} tone={item.countTone} label={item.label} />;
  return (
    <Link
      to={filterPath(item.filter)}
      onClick={onNavigate}
      aria-current={selected ? 'page' : undefined}
      aria-label={layout === 'rail' ? item.label : undefined}
      className={cn(ITEM_BASE, ITEM_LAYOUT[layout], selected && ITEM_SELECTED)}
    >
      <span className="relative inline-flex">
        <Icon className="size-5" aria-hidden="true" />
        {layout === 'rail' && countBadge ? (
          <span className="absolute -top-2 -right-4 [&>span]:ring-2 [&>span]:ring-sidebar">{countBadge}</span>
        ) : null}
      </span>
      {layout === 'rail' ? (
        <span className="text-xs font-medium">{item.shortLabel}</span>
      ) : (
        <>
          <span className="flex-1 text-sm font-medium">{item.label}</span>
          {countBadge}
        </>
      )}
    </Link>
  );
}

export function NavList({ layout, onNavigate }: Props) {
  const activeFilter = useActiveFilter();
  const counts = useDocumentCounts();
  return (
    <nav aria-label="Document views">
      <ul className={cn('flex flex-col gap-1', layout === 'rail' && 'items-center')}>
        {NAV_ITEMS.map((item) => (
          <li key={item.filter} className={layout === 'sheet' ? 'w-full' : undefined}>
            <NavLink
              item={item}
              layout={layout}
              selected={activeFilter === item.filter}
              count={counts ? counts[item.filter] : null}
              onNavigate={onNavigate}
            />
          </li>
        ))}
      </ul>
    </nav>
  );
}
