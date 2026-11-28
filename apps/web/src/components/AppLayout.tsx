import { useState } from 'react';
import { Outlet, useMatch } from 'react-router';
import { NavRail } from '@/components/NavRail';
import { TopBar } from '@/components/TopBar';

/** What pages get from the layout through the router's outlet context. */
export interface LayoutContext {
  setDocumentTitle: (title: string | null) => void;
}

export function AppLayout() {
  const [documentTitle, setDocumentTitle] = useState<string | null>(null);
  const isDocumentPage = useMatch('/documents/:id') !== null;
  const context: LayoutContext = { setDocumentTitle };

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <TopBar documentTitle={documentTitle} isDocumentPage={isDocumentPage} />
      <div className="flex min-h-0 flex-1">
        <NavRail />
        <main className="min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
          <Outlet context={context} />
        </main>
      </div>
    </div>
  );
}
