import { useEffect, useRef } from 'react';

export interface ShortcutHandlers {
  next: () => void;
  previous: () => void;
  approve: () => void;
  correct: () => void;
  help: () => void;
}

const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const TYPING_ROLES = new Set(['textbox', 'combobox', 'listbox', 'menu', 'menuitem', 'menuitemradio']);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (TYPING_TAGS.has(target.tagName) || target.isContentEditable) return true;
  const role = target.getAttribute('role');
  return role !== null && TYPING_ROLES.has(role);
}

function isOverlayOpen(): boolean {
  return document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null;
}

function runShortcut(key: string, handlers: ShortcutHandlers): boolean {
  if (key === 'j') handlers.next();
  else if (key === 'k') handlers.previous();
  else if (key === 'a') handlers.approve();
  else if (key === 'c') handlers.correct();
  else if (key === '?') handlers.help();
  else return false;
  return true;
}

/**
 * j / k / a / c / ? on the document page. Ignored while typing in a field and while a dialog, sheet or
 * menu is open.
 */
export function useReviewShortcuts(handlers: ShortcutHandlers, enabled: boolean): void {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target) || isOverlayOpen()) return;
      if (runShortcut(event.key, latest.current)) event.preventDefault();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
