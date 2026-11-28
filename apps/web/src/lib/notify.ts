import { toast } from 'sonner';

type ToastPosition = 'bottom-right' | 'top-center';

/** Desktop toasts sit bottom-right; on a phone they sit top-center, away from the thumb and the sheets. */
function toastPosition(): ToastPosition {
  return window.matchMedia('(min-width: 768px)').matches ? 'bottom-right' : 'top-center';
}

export function notifySuccess(message: string): void {
  toast.success(message, { position: toastPosition() });
}

export function notifyError(message: string): void {
  toast.error(message, { position: toastPosition() });
}

export function notifyInfo(message: string): void {
  toast.info(message, { position: toastPosition() });
}
