import { useSyncExternalStore } from 'react';
import { SCENE_EVENT } from '../../shared/frame';

export type SceneName = 'review-dialog' | 'approve-toast';

const SCENE_LIFETIME_MS = 8000;

interface PendingScene {
  name: SceneName;
  expiresAt: number;
}

let pendingScene: PendingScene | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function isSceneName(value: unknown): value is SceneName {
  return value === 'review-dialog' || value === 'approve-toast';
}

/** Starts listening for the outer page's scene messages. The document page picks the scene up through app state. */
export function listenForScenes(): void {
  window.addEventListener(SCENE_EVENT, (event) => {
    const name = (event as CustomEvent<unknown>).detail;
    if (!isSceneName(name)) return;
    pendingScene = { name, expiresAt: Date.now() + SCENE_LIFETIME_MS };
    emit();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshot(): PendingScene | null {
  return pendingScene;
}

/** The scene waiting to be played, or null (also null once it is older than a few seconds). */
export function usePendingScene(): SceneName | null {
  const scene = useSyncExternalStore(subscribe, snapshot);
  if (!scene || Date.now() > scene.expiresAt) return null;
  return scene.name;
}

export function consumeScene(): void {
  pendingScene = null;
  emit();
}
