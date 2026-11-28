import { useState } from 'react';
import { MenuIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { TOUCH_ICON_BUTTON } from '../lib/touch';
import { VIEWS } from '../lib/views';
import { OverlayCloseButton } from './OverlayCloseButton';
import { useActiveView, useViewCounts, ViewCount } from './ViewTabs';

/**
 * Below lg the views collapse into this menu. It is a Sheet from the top: the list is four short
 * rows, so it unrolls from the button that opened it instead of covering the screen like a drawer.
 */
export function ViewsMenu() {
  const [open, setOpen] = useState(false);
  const counts = useViewCounts();
  const activeView = useActiveView();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className={TOUCH_ICON_BUTTON} aria-label="Open the views menu">
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent side="top" showCloseButton={false} className="rounded-b-xl">
        <OverlayCloseButton />
        <SheetHeader>
          <SheetTitle>Views</SheetTitle>
          <SheetDescription className="sr-only">Choose which documents to list.</SheetDescription>
        </SheetHeader>
        <nav aria-label="Views" className="grid px-2 pb-3">
          {VIEWS.map((view) => {
            const isActive = view.id === activeView;
            return (
              <Link
                key={view.id}
                to={view.to}
                onClick={() => setOpen(false)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex h-12 items-center justify-between rounded-lg px-3 text-base',
                  isActive ? 'bg-accent font-medium text-primary' : 'text-foreground hover:bg-muted',
                )}
              >
                {view.label}
                <ViewCount view={view} counts={counts} />
              </Link>
            );
          })}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
