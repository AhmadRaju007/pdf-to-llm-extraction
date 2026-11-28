import { useState } from 'react';
import { Outlet, useMatch, useNavigate, useSearchParams } from 'react-router';
import { useDocuments } from '@/lib/queries';
import { useLayoutMode } from '../hooks/use-layout-mode';
import { useShortcuts } from '../hooks/use-shortcuts';
import { adjacentDocumentId, documentHref, filterDocuments, parseQueueView } from '../lib/queue-views';
import { QueuePane } from './QueuePane';
import { ShortcutsDialog } from './ShortcutsDialog';
import { StatusBar } from './StatusBar';

/** [ and ] move to the previous and next document of the open queue view. */
function useQueueShortcuts(onHelp: () => void) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const openDocumentId = useMatch('/documents/:id')?.params.id ?? null;
  const { data } = useDocuments();
  const view = parseQueueView(searchParams.get('filter'));
  const documents = filterDocuments(data ?? [], view);

  function openAdjacent(direction: 1 | -1) {
    const targetId = adjacentDocumentId(documents, openDocumentId, direction);
    if (targetId && targetId !== openDocumentId) void navigate(documentHref(targetId, view));
  }

  useShortcuts({
    '?': onHelp,
    '[': openDocumentId ? () => openAdjacent(-1) : undefined,
    ']': openDocumentId ? () => openAdjacent(1) : undefined,
  });
}

/** The console frame: queue pane on desktop, the page in the middle, status bar at the bottom. */
export function ConsoleLayout() {
  const mode = useLayoutMode();
  const [helpOpen, setHelpOpen] = useState(false);
  useQueueShortcuts(() => setHelpOpen(true));

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <div className="flex min-h-0 flex-1">
        {mode === 'desktop' ? (
          <aside aria-label="Queue" className="w-72 shrink-0 border-r border-sidebar-border">
            <QueuePane />
          </aside>
        ) : null}
        <main className="min-w-0 flex-1 overflow-hidden">
          <Outlet />
        </main>
      </div>
      {mode === 'desktop' ? <StatusBar onHelp={() => setHelpOpen(true)} /> : null}
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </div>
  );
}
