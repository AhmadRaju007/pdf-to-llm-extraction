import { useEffect, useRef, useState } from 'react';

const FLASH_MS = 150;

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** True for 150 ms after `status` changes (never on first render, never under reduced motion). */
export function useStatusFlash(status: string): boolean {
  const [flashing, setFlashing] = useState(false);
  const previousStatus = useRef(status);

  useEffect(() => {
    if (previousStatus.current === status) return;
    previousStatus.current = status;
    if (prefersReducedMotion()) return;
    setFlashing(true);
    const timer = window.setTimeout(() => setFlashing(false), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  return flashing;
}
