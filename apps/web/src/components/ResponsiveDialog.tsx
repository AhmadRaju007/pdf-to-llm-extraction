import { createContext, useContext, type ReactNode } from 'react';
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
import { useIsMd } from '@/hooks/use-media-query';
import { TOUCH_ICON_BUTTON } from '@/lib/touch';
import { cn } from '@/lib/utils';

const LayoutContext = createContext<'dialog' | 'sheet'>('dialog');

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** Id of the element that gets focus when the dialog opens. Default: the first focusable element. */
  initialFocusId?: string;
  /** Where focus goes when the dialog closes. Default: the element that opened it, or the page when there is none. */
  returnFocusTarget?: () => HTMLElement | null;
  children: ReactNode;
}

function CloseButton({ asSheet }: { asSheet: boolean }) {
  const Close = asSheet ? SheetClose : DialogClose;
  return (
    <Close asChild>
      <Button variant="ghost" size="icon" className={cn(TOUCH_ICON_BUTTON, 'absolute top-2 right-2')}>
        <XIcon />
        <span className="sr-only">Close</span>
      </Button>
    </Close>
  );
}

function useInitialFocus(initialFocusId: string | undefined) {
  return (event: Event) => {
    const target = initialFocusId ? document.getElementById(initialFocusId) : null;
    if (!target) return;
    event.preventDefault();
    target.focus();
  };
}

function useReturnFocus(returnFocusTarget: (() => HTMLElement | null) | undefined) {
  return (event: Event) => {
    const target = returnFocusTarget?.();
    if (!target) return;
    event.preventDefault();
    target.focus();
  };
}

/** A centred dialog from md up, a bottom sheet (full width, rounded top, scrolls past 90% of the height) below. */
export function ResponsiveDialog({ open, onOpenChange, title, description, initialFocusId, returnFocusTarget, children }: Props) {
  const isMd = useIsMd();
  const focusInitial = useInitialFocus(initialFocusId);
  const focusOnClose = useReturnFocus(returnFocusTarget);

  if (isMd) {
    return (
      <LayoutContext value="dialog">
        <Dialog open={open} onOpenChange={onOpenChange}>
          <DialogContent
            showCloseButton={false}
            onOpenAutoFocus={focusInitial}
            onCloseAutoFocus={focusOnClose}
            className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
          >
            <DialogHeader className="pr-10">
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            {children}
            <CloseButton asSheet={false} />
          </DialogContent>
        </Dialog>
      </LayoutContext>
    );
  }

  return (
    <LayoutContext value="sheet">
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          onOpenAutoFocus={focusInitial}
          onCloseAutoFocus={focusOnClose}
          className="max-h-[90dvh] w-full overflow-y-auto rounded-t-xl"
        >
          <SheetHeader className="pr-14">
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          <div className="grid gap-4 px-4 pb-4">{children}</div>
          <CloseButton asSheet />
        </SheetContent>
      </Sheet>
    </LayoutContext>
  );
}

/** Buttons at the bottom of a ResponsiveDialog. Stacked on a phone, in a row from sm up. */
export function ResponsiveDialogFooter({ children }: { children: ReactNode }) {
  const layout = useContext(LayoutContext);
  if (layout === 'dialog') return <DialogFooter>{children}</DialogFooter>;
  return <SheetFooter className="mt-0 gap-2 p-0">{children}</SheetFooter>;
}
