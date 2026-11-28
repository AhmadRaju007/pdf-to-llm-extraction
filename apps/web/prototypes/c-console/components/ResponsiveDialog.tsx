import type { ReactNode } from 'react';
import { XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useLayoutMode } from '../hooks/use-layout-mode';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Called when the dialog opens; call event.preventDefault() to take over the initial focus. */
  onOpenAutoFocus?: (event: Event) => void;
}

const CLOSE_BUTTON_CLASS = 'absolute top-2 right-2 max-lg:size-11';

/** A Dialog from 768 px up and a bottom Sheet (full width, rounded top, 90dvh at most) below that. */
export function ResponsiveDialog({ open, onOpenChange, title, description, children, footer, onOpenAutoFocus }: Props) {
  const isPhone = useLayoutMode() === 'phone';

  if (isPhone) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          onOpenAutoFocus={onOpenAutoFocus}
          className="max-h-[90dvh] overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)]"
        >
          <SheetHeader className="pr-14">
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          <SheetClose asChild>
            <Button variant="ghost" size="icon" className={CLOSE_BUTTON_CLASS}>
              <XIcon />
              <span className="sr-only">Close</span>
            </Button>
          </SheetClose>
          <div className="grid gap-3 px-4">{children}</div>
          {footer ? <SheetFooter>{footer}</SheetFooter> : null}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} onOpenAutoFocus={onOpenAutoFocus} className="sm:max-w-md">
        <DialogHeader className="pr-10">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogClose asChild>
          <Button variant="ghost" size="icon" className={CLOSE_BUTTON_CLASS}>
            <XIcon />
            <span className="sr-only">Close</span>
          </Button>
        </DialogClose>
        <div className="grid gap-3">{children}</div>
        {footer ? <DialogFooter>{footer}</DialogFooter> : null}
      </DialogContent>
    </Dialog>
  );
}
