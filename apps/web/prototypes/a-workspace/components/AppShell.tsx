import { useState } from 'react';
import { Outlet, useMatch } from 'react-router';
import { useShortcutKey } from '../hooks/use-shortcut-key';
import { NavRail } from './NavRail';
import { ShortcutsDialog } from './ShortcutsDialog';
import { TopBar } from './TopBar';

/** What pages get from the shell through the router's outlet context. */
export interface ShellContext {
  setDocumentTitle: (title: string | null) => void;
}

export function AppShell() {
  const [documentTitle, setDocumentTitle] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const isDocumentPage = useMatch('/documents/:id') !== null;
  useShortcutKey('?', () => setShortcutsOpen(true), true);

  const context: ShellContext = { setDocumentTitle };
  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <TopBar documentTitle={documentTitle} isDocumentPage={isDocumentPage} onShowShortcuts={() => setShortcutsOpen(true)} />
      <div className="flex min-h-0 flex-1">
        <NavRail />
        <main className="min-w-0 flex-1 overflow-y-auto">
          <Outlet context={context} />
        </main>
      </div>
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}
