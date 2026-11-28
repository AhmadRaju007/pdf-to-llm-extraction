import { useSyncExternalStore } from 'react';
import { SCENE_EVENT } from '../shared/frame';

/*
 * The outer page's scenes that need an action ("review-dialog", "approve-toast") are kept as a pending
 * request in this small store. The open document page picks it up and performs it through its own
 * state and mutations, not by clicking buttons in the DOM.
 */
export type SceneName = 'review-dialog' | 'approve-toast';

export interface PendingScene {
  name: SceneName;
  requestedAt: number;
}

/** A scene that nobody picked up for this long is dropped, so an old one never fires on a later page. */
export const SCENE_MAX_AGE_MS = 8000;

let pendingScene: PendingScene | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function isSceneName(name: unknown): name is SceneName {
  return name === 'review-dialog' || name === 'approve-toast';
}

export function listenForScenes(): void {
  window.addEventListener(SCENE_EVENT, (event) => {
    const name = (event as CustomEvent<unknown>).detail;
    if (!isSceneName(name)) return;
    pendingScene = { name, requestedAt: Date.now() };
    emit();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePendingScene(): PendingScene | null {
  return useSyncExternalStore(subscribe, () => pendingScene);
}

export function consumeScene(): void {
  pendingScene = null;
  emit();
}
