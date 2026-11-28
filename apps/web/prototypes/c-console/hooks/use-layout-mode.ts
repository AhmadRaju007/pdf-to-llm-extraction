import { useSyncExternalStore } from 'react';

export type LayoutMode = 'phone' | 'tablet' | 'desktop';

const DESKTOP_QUERY = '(min-width: 1024px)';
const TABLET_QUERY = '(min-width: 768px)';

function subscribe(onChange: () => void): () => void {
  const queries = [window.matchMedia(DESKTOP_QUERY), window.matchMedia(TABLET_QUERY)];
  for (const query of queries) query.addEventListener('change', onChange);
  return () => {
    for (const query of queries) query.removeEventListener('change', onChange);
  };
}

function readMode(): LayoutMode {
  if (window.matchMedia(DESKTOP_QUERY).matches) return 'desktop';
  if (window.matchMedia(TABLET_QUERY).matches) return 'tablet';
  return 'phone';
}

/** Desktop is 1024 and up, tablet 768 to 1023, phone below 768. */
export function useLayoutMode(): LayoutMode {
  return useSyncExternalStore(subscribe, readMode, () => 'desktop');
}
