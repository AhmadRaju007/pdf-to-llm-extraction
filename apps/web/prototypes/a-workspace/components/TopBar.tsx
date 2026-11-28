import { KeyboardIcon, ScanTextIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ModeMenu } from './ModeMenu';
import { NavSheet } from './NavSheet';
import { TopBreadcrumb } from './TopBreadcrumb';

interface Props {
  /** Title of the open document, for the breadcrumb. Null on the list page. */
  documentTitle: string | null;
  isDocumentPage: boolean;
  onShowShortcuts: () => void;
}

export function TopBar({ documentTitle, isDocumentPage, onShowShortcuts }: Props) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-sidebar-border bg-sidebar px-2 text-sidebar-foreground sm:px-4">
      <NavSheet />
      <Link
        to="/"
        className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-2 font-heading text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring lg:h-10"
      >
        <ScanTextIcon className="size-6" aria-hidden="true" />
        <span className="hidden sm:inline">Extraction review</span>
      </Link>
      <div className="hidden min-w-0 flex-1 md:block">
        <TopBreadcrumb documentTitle={documentTitle} isDocumentPage={isDocumentPage} />
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              onClick={onShowShortcuts}
              aria-label="Keyboard shortcuts"
              className="hidden h-11 px-3 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground md:inline-flex lg:h-8 lg:px-2"
            >
              <KeyboardIcon aria-hidden="true" />
              <Kbd>?</Kbd>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Keyboard shortcuts</TooltipContent>
        </Tooltip>
        <ModeMenu />
      </div>
    </header>
  );
}
