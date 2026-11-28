import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { MEDIA_MD, useMediaQuery } from '../hooks/useMediaQuery';
import { OverlayCloseButton } from './OverlayCloseButton';

interface ResponsiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Classes for the dialog box from md up. */
  className?: string;
  onOpenAutoFocus?: (event: Event) => void;
}

/** A Dialog from md up, a bottom Sheet (full width, rounded top, scrolls) below md. */
export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  onOpenAutoFocus,
}: ResponsiveDialogProps) {
  const isWide = useMediaQuery(MEDIA_MD);

  if (isWide) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          className={cn('sm:max-w-md', className)}
          onOpenAutoFocus={onOpenAutoFocus}
        >
          <OverlayCloseButton />
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {children}
          {footer ? <DialogFooter>{footer}</DialogFooter> : null}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="max-h-[90dvh] w-full overflow-y-auto rounded-t-xl"
        onOpenAutoFocus={onOpenAutoFocus}
      >
        <OverlayCloseButton />
        <SheetHeader className="pr-14">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="grid gap-3 px-4">{children}</div>
        {footer ? <SheetFooter className="flex-col-reverse">{footer}</SheetFooter> : null}
      </SheetContent>
    </Sheet>
  );
}
