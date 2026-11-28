import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';

const SHORTCUTS: readonly { keys: string[]; text: string }[] = [
  { keys: ['j', 'k'], text: 'Next and previous value (or document in the table)' },
  { keys: ['a'], text: 'Approve the selected value, then jump to the next one that needs review' },
  { keys: ['c'], text: 'Correct the selected value (opens the review dialog)' },
  { keys: ['['], text: 'Previous document in the queue' },
  { keys: [']'], text: 'Next document in the queue' },
  { keys: ['Enter'], text: 'Open the document (on the documents table); approve in the review dialog' },
  { keys: ['Ctrl', 'Enter'], text: 'Submit the review dialog (Cmd on a Mac)' },
  { keys: ['?'], text: 'This list' },
];

/** The help dialog behind the "?" key. */
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Single keys work anywhere except while you type in a field or a dialog is open.</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2">
          {SHORTCUTS.map((shortcut) => (
            <li key={shortcut.text} className="grid grid-cols-[7rem_1fr] items-baseline gap-3 text-sm">
              <span className="flex flex-wrap gap-1">
                {shortcut.keys.map((key) => (
                  <Kbd key={key}>{key}</Kbd>
                ))}
              </span>
              <span>{shortcut.text}</span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
