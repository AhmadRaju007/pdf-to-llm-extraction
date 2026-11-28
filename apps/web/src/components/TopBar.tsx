import { KeyboardIcon, ScanTextIcon } from 'lucide-react';
import { Link } from 'react-router';
import { NavSheet } from '@/components/NavSheet';
import { ShortcutsDialog } from '@/components/ShortcutsDialog';
import { ThemeMenu } from '@/components/ThemeMenu';
import { TopBreadcrumb } from '@/components/TopBreadcrumb';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { setShortcutsDialogOpen, useShortcutsDialogOpen } from '@/hooks/use-shortcuts-dialog';

interface Props {
  /** Title of the open document, for the breadcrumb. Null on the list page. */
  documentTitle: string | null;
  isDocumentPage: boolean;
}

function ShortcutsButton() {
  const open = useShortcutsDialogOpen();
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            onClick={() => setShortcutsDialogOpen(true)}
            aria-label="Keyboard shortcuts"
            className="hidden h-11 px-3 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground md:inline-flex lg:h-8 lg:px-2"
          >
            <KeyboardIcon aria-hidden="true" />
            <Kbd>?</Kbd>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Keyboard shortcuts</TooltipContent>
      </Tooltip>
      <ShortcutsDialog open={open} onOpenChange={setShortcutsDialogOpen} />
    </>
  );
}

export function TopBar({ documentTitle, isDocumentPage }: Props) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-sidebar-border bg-sidebar px-2 text-sidebar-foreground sm:px-4">
      <NavSheet />
      <Link
        to="/"
        aria-label="Extraction review"
        className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-2 font-heading text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring lg:h-10"
      >
        <ScanTextIcon className="size-6" aria-hidden="true" />
        <span className="hidden sm:inline">Extraction review</span>
      </Link>
      <div className="hidden min-w-0 flex-1 md:block">
        <TopBreadcrumb documentTitle={documentTitle} isDocumentPage={isDocumentPage} />
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0">
        <ShortcutsButton />
        <ThemeMenu />
      </div>
    </header>
  );
}
