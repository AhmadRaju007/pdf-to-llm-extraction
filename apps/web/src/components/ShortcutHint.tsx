import { Kbd } from '@/components/ui/kbd';

export function ShortcutHint() {
  return (
    <div
      className="hidden shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t bg-muted/50 px-4 py-2 text-xs text-muted-foreground md:flex"
      aria-label="Keyboard shortcuts"
    >
      <span className="inline-flex items-center gap-1">
        <Kbd>j</Kbd>
        <Kbd>k</Kbd> move
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>a</Kbd> approve
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>Shift</Kbd>
        <Kbd>A</Kbd> approve all
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>c</Kbd> correct
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>?</Kbd> all shortcuts
      </span>
    </div>
  );
}
