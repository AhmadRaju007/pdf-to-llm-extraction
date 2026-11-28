import { toast } from 'sonner';

const TABLET_QUERY = '(min-width: 768px)';

/** Toasts sit bottom-right (above the status bar) on desktop and top-center on a phone. */
function toastPosition() {
  return window.matchMedia(TABLET_QUERY).matches ? 'bottom-right' : 'top-center';
}

export function notifySuccess(message: string): void {
  toast.success(message, { position: toastPosition() });
}

export function notifyInfo(message: string): void {
  toast.info(message, { position: toastPosition() });
}

export function notifyError(message: string): void {
  toast.error(message, { position: toastPosition() });
}
