import type { ReactNode } from 'react';
import { Kbd } from '@/components/ui/kbd';
import { ResponsiveDialog } from '@/components/ResponsiveDialog';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SHORTCUTS: readonly { keys: readonly string[]; description: string }[] = [
  { keys: ['j'], description: 'Select the next value' },
  { keys: ['k'], description: 'Select the previous value' },
  { keys: ['a'], description: 'Approve the selected value, then select the next one that needs review' },
  { keys: ['Shift', 'A'], description: 'Approve all pending values' },
  { keys: ['c'], description: 'Correct the selected value' },
  { keys: ['?'], description: 'Show this list' },
];

function ShortcutRow({ keys, children }: { keys: readonly string[]; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-2">
      <span className="flex w-20 shrink-0 gap-1">
        {keys.map((key) => (
          <Kbd key={key}>{key}</Kbd>
        ))}
      </span>
      <span className="text-sm">{children}</span>
    </li>
  );
}

export function ShortcutsDialog({ open, onOpenChange }: Props) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Keyboard shortcuts"
      description="They work on the current version of a document once it is extracted."
    >
      <ul className="divide-y divide-border">
        {SHORTCUTS.map((shortcut) => (
          <ShortcutRow key={shortcut.keys.join('+')} keys={shortcut.keys}>
            {shortcut.description}
          </ShortcutRow>
        ))}
      </ul>
    </ResponsiveDialog>
  );
}
