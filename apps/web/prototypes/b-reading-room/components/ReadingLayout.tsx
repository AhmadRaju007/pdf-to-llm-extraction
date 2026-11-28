import { useState } from 'react';
import { KeyboardIcon } from 'lucide-react';
import { Link, Outlet, useOutletContext } from 'react-router';
import { Button } from '@/components/ui/button';
import { MEDIA_LG, useMediaQuery } from '../hooks/useMediaQuery';
import { TOUCH_ICON_BUTTON } from '../lib/touch';
import { ModeMenu } from './ModeMenu';
import { ShortcutsDialog } from './ShortcutsDialog';
import { ViewsMenu } from './ViewsMenu';
import { ViewTabs } from './ViewTabs';

export interface ReadingLayoutContext {
  openShortcuts: () => void;
}

export function useReadingLayout(): ReadingLayoutContext {
  return useOutletContext<ReadingLayoutContext>();
}

/** A light top bar: wordmark, the four views as quiet tabs, shortcuts and the colour mode. */
export function ReadingLayout() {
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const isDesktop = useMediaQuery(MEDIA_LG);
  const context: ReadingLayoutContext = { openShortcuts: () => setShortcutsOpen(true) };

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-7xl items-stretch gap-2 px-4 md:px-8">
          <div className="flex items-center gap-1 lg:gap-8">
            {isDesktop ? null : <ViewsMenu />}
            <Link to="/" className="inline-flex min-h-11 items-center font-heading text-lg font-semibold tracking-tight lg:min-h-0">
              Extraction review
            </Link>
          </div>
          {isDesktop ? <ViewTabs /> : null}
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className={TOUCH_ICON_BUTTON}
              aria-label="Keyboard shortcuts"
              onClick={context.openShortcuts}
            >
              <KeyboardIcon />
            </Button>
            <ModeMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-10">
        <Outlet context={context} />
      </main>
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
