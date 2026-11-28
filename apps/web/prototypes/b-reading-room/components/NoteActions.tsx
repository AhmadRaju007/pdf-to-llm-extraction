import type { ValueView } from '@lomi/core';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type ReviewMode = 'enabled' | 'disabled' | 'hidden';

interface NoteActionsProps {
  value: ValueView;
  reviewMode: ReviewMode;
  onApprove: () => void;
  onCorrect: () => void;
  /**
   * margin-selected: in the flow under the note. margin-floating: a small chip that appears on hover or
   * focus. touch: always visible, two big buttons.
   */
  layout: 'margin-selected' | 'margin-floating' | 'touch';
}

const LAYOUT_CLASS: Record<NoteActionsProps['layout'], string> = {
  'margin-selected': 'relative mt-3 flex gap-2',
  'margin-floating':
    'absolute top-full right-2 z-10 -mt-2 flex gap-1 rounded-lg border bg-popover p-1 opacity-0 shadow-xs group-hover:opacity-100 group-focus-within:opacity-100',
  touch: 'relative mt-3 flex gap-2 *:flex-1',
};

export function NoteActions({ value, reviewMode, onApprove, onCorrect, layout }: NoteActionsProps) {
  if (reviewMode === 'hidden') return null;
  const disabled = reviewMode === 'disabled';
  const buttonSize = layout === 'touch' ? 'h-11' : '';
  return (
    <div className={cn(LAYOUT_CLASS[layout])}>
      <Button
        size="sm"
        variant="outline"
        className={buttonSize}
        disabled={disabled}
        aria-label={`Approve ${value.label}`}
        onClick={onApprove}
      >
        Approve
      </Button>
      <Button
        size="sm"
        variant="outline"
        className={buttonSize}
        disabled={disabled}
        aria-label={`Correct ${value.label}`}
        onClick={onCorrect}
      >
        Correct
      </Button>
    </div>
  );
}
