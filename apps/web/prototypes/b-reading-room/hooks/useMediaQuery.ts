import { useCallback, useSyncExternalStore } from 'react';

export const MEDIA_MD = '(min-width: 768px)';
export const MEDIA_LG = '(min-width: 1024px)';

/** Follows a CSS media query. The first render already has the right answer, so nothing flashes. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
