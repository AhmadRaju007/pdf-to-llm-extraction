import { useShortcutKey } from '@/hooks/use-shortcut-key';

interface ReviewShortcuts {
  enabled: boolean;
  onNext: () => void;
  onPrevious: () => void;
  onApprove: () => void;
  onCorrect: () => void;
  onShowShortcuts: () => void;
}

/** j / k move the selection, a approves it, c opens the correction dialog, ? lists the shortcuts. */
export function useReviewShortcuts({ enabled, onNext, onPrevious, onApprove, onCorrect, onShowShortcuts }: ReviewShortcuts): void {
  useShortcutKey('j', onNext, enabled);
  useShortcutKey('k', onPrevious, enabled);
  useShortcutKey('a', onApprove, enabled);
  useShortcutKey('c', onCorrect, enabled);
  useShortcutKey('?', onShowShortcuts, enabled);
}
