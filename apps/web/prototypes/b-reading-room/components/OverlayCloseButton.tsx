import { XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogClose } from '@/components/ui/dialog';

/**
 * The close button of dialogs and sheets. The shared ones are 28 px; this one is 44 px below lg. The
 * shared content components hide theirs (showCloseButton={false}) so only this one shows.
 */
export function OverlayCloseButton() {
  return (
    <DialogClose asChild>
      <Button variant="ghost" size="icon" className="absolute top-2 right-2 size-11 lg:size-8">
        <XIcon />
        <span className="sr-only">Close</span>
      </Button>
    </DialogClose>
  );
}
