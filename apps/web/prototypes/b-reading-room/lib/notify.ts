import { toast } from 'sonner';

/*
 * The harness mounts one Toaster at its default position. The reading room wants toasts near the
 * reader's eye, so each toast asks for top-center itself.
 */
const TOAST_POSITION = 'top-center';

export function notifySuccess(message: string): void {
  toast.success(message, { position: TOAST_POSITION });
}

export function notifyError(message: string): void {
  toast.error(message, { position: TOAST_POSITION });
}
