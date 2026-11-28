import { SCENE_EVENT } from '../../shared/frame';

export type SceneName = 'review-dialog' | 'approve-toast';

const SCENE_NAMES: readonly string[] = ['review-dialog', 'approve-toast'];
const SCENE_EXPIRES_MS = 8000;

interface PendingScene {
  name: SceneName;
  receivedAt: number;
}

let pendingScene: PendingScene | null = null;
const subscribers = new Set<() => void>();

function isSceneName(value: string): value is SceneName {
  return SCENE_NAMES.includes(value);
}

/** Remembers the scene the outer page asked for; the detail page performs it once its data has loaded. */
export function listenForScenes(): void {
  window.addEventListener(SCENE_EVENT, (event) => {
    const name = (event as CustomEvent<string>).detail;
    if (!isSceneName(name)) return;
    pendingScene = { name, receivedAt: Date.now() };
    for (const subscriber of subscribers) subscriber();
  });
}

export function subscribeToScenes(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => subscribers.delete(subscriber);
}

/** The waiting scene, or null when there is none or it is stale. Does not consume it. */
export function readPendingScene(): SceneName | null {
  if (!pendingScene) return null;
  if (Date.now() - pendingScene.receivedAt > SCENE_EXPIRES_MS) return null;
  return pendingScene.name;
}

export function clearPendingScene(): void {
  pendingScene = null;
}
