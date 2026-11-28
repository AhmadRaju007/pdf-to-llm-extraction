/*
 * The in-iframe side of the postMessage protocol with the outer page (shared/outer.template.html).
 *
 * Outer page -> frame:
 *   { type: 'mode', mode: 'light' | 'dark' }   toggle the dark class on <html>
 *   { type: 'navigate', path }                 call the navigate function the option registered
 *   { type: 'scene', name }                    dispatch window CustomEvent "proto:scene" (detail: name)
 *   { type: 'reset' }                          reset the mock API state and refetch
 * Frame -> outer page:
 *   { type: 'ready' }                          posted once the app is mounted
 *   { type: 'location', path }                 posted on every route change
 */

export type FrameMode = 'light' | 'dark';

export const SCENE_EVENT = 'proto:scene';

type OuterMessage =
  | { type: 'mode'; mode: FrameMode }
  | { type: 'navigate'; path: string }
  | { type: 'scene'; name: string }
  | { type: 'reset' };

type NavigateHandler = (path: string) => void;
type ResetHandler = () => void;
type ModeHandler = (mode: FrameMode) => void;

let navigateHandler: NavigateHandler | null = null;
let pendingPath: string | null = null;
const resetHandlers = new Set<ResetHandler>();
const modeHandlers = new Set<ModeHandler>();
let listening = false;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseOuterMessage(data: unknown): OuterMessage | null {
  if (!isRecord(data)) return null;
  if (data.type === 'mode' && (data.mode === 'light' || data.mode === 'dark')) return { type: 'mode', mode: data.mode };
  if (data.type === 'navigate' && typeof data.path === 'string') return { type: 'navigate', path: data.path };
  if (data.type === 'scene' && typeof data.name === 'string') return { type: 'scene', name: data.name };
  if (data.type === 'reset') return { type: 'reset' };
  return null;
}

export function applyMode(mode: FrameMode): void {
  document.documentElement.classList.toggle('dark', mode === 'dark');
  document.documentElement.style.colorScheme = mode;
  for (const handler of modeHandlers) handler(mode);
}

// Navigating to the page that is already open would leave a dialog from the last scene on screen.
function closeOpenDialogs(): void {
  if (!document.querySelector('[role="dialog"]')) return;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

function handleMessage(event: MessageEvent): void {
  if (event.source !== window.parent || event.origin !== window.location.origin) return;
  const message = parseOuterMessage(event.data);
  if (!message) return;

  if (message.type === 'mode') {
    applyMode(message.mode);
    return;
  }
  if (message.type === 'navigate') {
    closeOpenDialogs();
    if (navigateHandler) navigateHandler(message.path);
    else pendingPath = message.path;
    return;
  }
  if (message.type === 'scene') {
    window.dispatchEvent(new CustomEvent<string>(SCENE_EVENT, { detail: message.name }));
    return;
  }
  for (const handler of resetHandlers) handler();
}

function postToParent(message: { type: 'ready' } | { type: 'location'; path: string }): void {
  if (window.parent === window) return;
  window.parent.postMessage(message, window.location.origin);
}

/** Start listening to the outer page. Safe to call more than once. */
export function startFrameProtocol(): void {
  if (listening) return;
  listening = true;
  window.addEventListener('message', handleMessage);
}

/** Register the option's navigate function. Returns an unregister function. */
export function registerNavigate(handler: NavigateHandler): () => void {
  navigateHandler = handler;
  if (pendingPath !== null) {
    handler(pendingPath);
    pendingPath = null;
  }
  return () => {
    if (navigateHandler === handler) navigateHandler = null;
  };
}

export function registerReset(handler: ResetHandler): () => void {
  resetHandlers.add(handler);
  return () => resetHandlers.delete(handler);
}

export function registerModeListener(handler: ModeHandler): () => void {
  modeHandlers.add(handler);
  return () => modeHandlers.delete(handler);
}

export function postReady(): void {
  postToParent({ type: 'ready' });
}

export function postLocation(path: string): void {
  postToParent({ type: 'location', path });
}

/** The mode the outer page asked for in the iframe URL (?mode=dark). Defaults to light. */
export function readInitialMode(): FrameMode {
  return new URLSearchParams(window.location.search).get('mode') === 'dark' ? 'dark' : 'light';
}

/** The route the outer page asked for in the iframe URL (?path=/documents/x). Defaults to "/". */
export function readInitialPath(): string {
  const path = new URLSearchParams(window.location.search).get('path');
  return path?.startsWith('/') ? path : '/';
}
