import { useSyncExternalStore } from 'react';

function subscribeTo(query: string) {
  return (onChange: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  };
}

/** Live `matchMedia` result: a real media query, so the page and the iframe width agree. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    subscribeTo(query),
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** md and up: tables, dialogs instead of bottom sheets. */
export const useIsMd = () => useMediaQuery('(min-width: 768px)');

/** lg and up: the rail and the two resizable panels. */
export const useIsLg = () => useMediaQuery('(min-width: 1024px)');
