import { useEffect, useRef } from 'react';

export type ShortcutBindings = Partial<Record<string, () => void>>;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** A dialog, sheet or open select swallows the keyboard. */
function isOverlayOpen(): boolean {
  return document.querySelector('[role="dialog"], [role="listbox"], [role="menu"]') !== null;
}

/**
 * Single-key shortcuts on the document. Ignored while typing, while an overlay is open and with
 * Ctrl, Cmd or Alt held. The keys are `event.key` values such as "j", "[" or "?".
 */
export function useShortcuts(bindings: ShortcutBindings, enabled = true): void {
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  useEffect(() => {
    if (!enabled) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target) || isOverlayOpen()) return;
      const action = bindingsRef.current[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}
