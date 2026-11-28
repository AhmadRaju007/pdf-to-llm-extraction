import type { ValueView } from '@lomi/core';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useLastValue } from '../hooks/useLastValue';
import { OverlayCloseButton } from './OverlayCloseButton';
import { NoteActions, type ReviewMode } from './NoteActions';
import { NoteContent } from './NoteContent';

interface QuoteSheetProps {
  /** The value whose quote was tapped; null keeps the sheet closed. */
  value: ValueView | null;
  reviewMode: ReviewMode;
  onClose: () => void;
  onApprove: (value: ValueView) => void;
  onCorrect: (value: ValueView) => void;
}

/** Below lg, tapping a quote in the text opens that value's note in a bottom sheet. */
export function QuoteSheet({ value, reviewMode, onClose, onApprove, onCorrect }: QuoteSheetProps) {
  const shownValue = useLastValue(value);
  return (
    <Sheet
      open={value !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent side="bottom" showCloseButton={false} className="max-h-[90dvh] w-full overflow-y-auto rounded-t-xl">
        <OverlayCloseButton />
        <SheetHeader className="pr-14">
          <SheetTitle>{shownValue?.label ?? 'Value'}</SheetTitle>
          <SheetDescription>The note for the quote you tapped.</SheetDescription>
        </SheetHeader>
        {shownValue ? (
          <div className="px-4 pb-4">
            <NoteContent value={shownValue} expanded />
            <NoteActions
              value={shownValue}
              reviewMode={reviewMode}
              onApprove={() => onApprove(shownValue)}
              onCorrect={() => onCorrect(shownValue)}
              layout="touch"
            />
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
