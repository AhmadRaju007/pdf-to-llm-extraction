import { Kbd } from '@/components/ui/kbd';
import { ResponsiveDialog } from './ResponsiveDialog';

const SHORTCUTS: readonly { keys: string[]; text: string }[] = [
  { keys: ['j'], text: 'Next value in the document' },
  { keys: ['k'], text: 'Previous value in the document' },
  { keys: ['a'], text: 'Approve the selected value, then go to the next one that needs review' },
  { keys: ['c'], text: 'Correct the selected value' },
  { keys: ['?'], text: 'Show these shortcuts' },
];

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Keyboard shortcuts"
      description="They work on the page of an extracted document, when you are not typing in a field."
    >
      <dl className="grid gap-3 text-sm">
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.text} className="grid grid-cols-[3rem_1fr] items-start gap-3">
            <dt className="flex gap-1">
              {shortcut.keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
            </dt>
            <dd className="text-muted-foreground">{shortcut.text}</dd>
          </div>
        ))}
      </dl>
    </ResponsiveDialog>
  );
}
