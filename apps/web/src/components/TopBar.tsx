import { ScanTextIcon } from 'lucide-react';
import { Link } from 'react-router';
import { NavSheet } from '@/components/NavSheet';
import { ThemeMenu } from '@/components/ThemeMenu';
import { TopBreadcrumb } from '@/components/TopBreadcrumb';

interface Props {
  /** Title of the open document, for the breadcrumb. Null on the list page. */
  documentTitle: string | null;
  isDocumentPage: boolean;
}

export function TopBar({ documentTitle, isDocumentPage }: Props) {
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
        {/* Slice 4.6 adds the keyboard shortcuts button here, before the colour mode menu. */}
        <ThemeMenu />
      </div>
    </header>
  );
}
