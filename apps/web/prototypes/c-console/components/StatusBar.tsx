import { useMatch, useSearchParams } from 'react-router';
import { Kbd } from '@/components/ui/kbd';
import { useDocument, useDocuments } from '@/lib/queries';
import { isInFlight } from '@/lib/polling';
import { cn } from '@/lib/utils';

function parseVersion(raw: string | null): number | null {
  const parsed = Number(raw);
  return raw !== null && Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function Hint({ keys, text }: { keys: string[]; text: string }) {
  return (
    <span className="flex items-center gap-1">
      {keys.map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
      <span>{text}</span>
    </span>
  );
}

function ListHints() {
  return (
    <>
      <Hint keys={['j', 'k']} text="move" />
      <Hint keys={['Enter']} text="open" />
    </>
  );
}

function DetailHints() {
  return (
    <>
      <Hint keys={['j', 'k']} text="value" />
      <Hint keys={['a']} text="approve" />
      <Hint keys={['c']} text="correct" />
      <Hint keys={['[', ']']} text="prev/next doc" />
    </>
  );
}

interface LiveState {
  pending: number;
  version: string | null;
  polling: boolean;
}

function LiveReadout({ live }: { live: LiveState }) {
  return (
    <div className="flex shrink-0 items-center gap-3 font-mono tabular-nums" aria-label="Live state">
      <span>{live.pending} pending</span>
      {live.version ? <span>{live.version}</span> : null}
      <span className={cn(live.polling && 'text-status-extracting-foreground')}>polling {live.polling ? 'on' : 'off'}</span>
    </div>
  );
}

function DetailReadout({ documentId, version }: { documentId: string; version: number | null }) {
  const { data } = useDocument(documentId, version);
  return (
    <LiveReadout
      live={{
        pending: data?.summary.pending ?? 0,
        version: data ? `v${data.version.version}` : null,
        polling: isInFlight(data?.version.status),
      }}
    />
  );
}

function ListReadout() {
  const { data } = useDocuments();
  const items = data ?? [];
  return (
    <LiveReadout
      live={{
        pending: items.reduce((sum, item) => sum + item.needsReview, 0),
        version: null,
        polling: items.some((item) => isInFlight(item.status)),
      }}
    />
  );
}

/** Full-width bar at the bottom (desktop): shortcut hints on the left, live state in mono on the right. */
export function StatusBar({ onHelp }: { onHelp: () => void }) {
  const openDocumentId = useMatch('/documents/:id')?.params.id ?? null;
  const [searchParams] = useSearchParams();
  const versionParam = parseVersion(searchParams.get('version'));

  return (
    <footer className="flex h-8 shrink-0 items-center justify-between gap-4 border-t border-sidebar-border bg-sidebar px-3 text-xs text-muted-foreground">
      <div className="flex min-w-0 items-center gap-4 overflow-hidden">
        {openDocumentId ? <DetailHints /> : <ListHints />}
        <button type="button" onClick={onHelp} className="flex items-center gap-1 rounded-sm outline-none hover:text-foreground focus-visible:outline-2">
          <Kbd>?</Kbd>
          <span>help</span>
        </button>
      </div>
      {openDocumentId ? <DetailReadout documentId={openDocumentId} version={versionParam} /> : <ListReadout />}
    </footer>
  );
}
