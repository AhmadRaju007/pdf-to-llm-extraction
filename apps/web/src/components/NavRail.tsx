import { NavList } from '@/components/NavList';

/** The narrow icon rail, lg and up. Below lg the same list lives in NavSheet. */
export function NavRail() {
  return (
    <aside className="hidden w-18 shrink-0 border-r border-sidebar-border bg-sidebar px-2 py-3 text-sidebar-foreground lg:block">
      <NavList layout="rail" />
    </aside>
  );
}
