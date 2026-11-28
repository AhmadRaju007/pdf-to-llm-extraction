import { useState } from 'react';
import { MenuIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { TOUCH_ICON_BUTTON } from '@/lib/touch';
import { cn } from '@/lib/utils';
import { NavList } from '@/components/NavList';

const CHROME_BUTTON = 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-expanded:bg-sidebar-accent aria-expanded:text-sidebar-accent-foreground';

/** The navigation below lg: a menu button in the top bar that opens the same list in a left sheet. */
export function NavSheet() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open navigation" className={cn(TOUCH_ICON_BUTTON, CHROME_BUTTON, 'lg:hidden')}>
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" showCloseButton={false} className="border-sidebar-border bg-sidebar text-sidebar-foreground">
        <SheetHeader>
          <SheetTitle className="text-sidebar-foreground">Extraction review</SheetTitle>
          <SheetDescription className="text-sidebar-foreground/80">Choose which documents to show.</SheetDescription>
        </SheetHeader>
        <div className="px-4">
          <NavList layout="sheet" onNavigate={() => setOpen(false)} />
        </div>
        <SheetClose asChild>
          <Button variant="ghost" size="icon" className={cn(TOUCH_ICON_BUTTON, CHROME_BUTTON, 'absolute top-2 right-2')}>
            <XIcon />
            <span className="sr-only">Close</span>
          </Button>
        </SheetClose>
      </SheetContent>
    </Sheet>
  );
}
