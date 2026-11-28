import { useShortcutKey } from './use-shortcut-key';

interface ReviewShortcuts {
  enabled: boolean;
  onNext: () => void;
  onPrevious: () => void;
  onApprove: () => void;
  onCorrect: () => void;
}

/** j / k move the selection, a approves it, c opens the correction dialog. */
export function useReviewShortcuts({ enabled, onNext, onPrevious, onApprove, onCorrect }: ReviewShortcuts): void {
  useShortcutKey('j', onNext, enabled);
  useShortcutKey('k', onPrevious, enabled);
  useShortcutKey('a', onApprove, enabled);
  useShortcutKey('c', onCorrect, enabled);
}
