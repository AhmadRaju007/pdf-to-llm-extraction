import { Kbd } from '@/components/ui/kbd';

/** One quiet line under the page. Hidden below md, where there is usually no keyboard. */
export function ShortcutHint() {
  return (
    <p className="hidden flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground md:flex">
      <span className="inline-flex items-center gap-1">
        <Kbd>j</Kbd>
        <Kbd>k</Kbd> next or previous value
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>a</Kbd> approve
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>c</Kbd> correct
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>?</Kbd> all shortcuts
      </span>
    </p>
  );
}
