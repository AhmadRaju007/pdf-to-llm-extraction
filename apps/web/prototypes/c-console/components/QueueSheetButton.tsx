import { useState } from 'react';
import { ListIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { QueuePane } from './QueuePane';

/** Tablet only: the "Queue" button that opens the queue pane in a sheet on the left. */
export function QueueSheetButton() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="max-lg:h-11">
          <ListIcon data-icon="inline-start" />
          Queue
        </Button>
      </SheetTrigger>
      <SheetContent side="left" showCloseButton={false} className="gap-0 p-0 sm:max-w-80">
        <SheetTitle className="sr-only">Queue</SheetTitle>
        <SheetDescription className="sr-only">Documents grouped by what needs doing next.</SheetDescription>
        <QueuePane onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
