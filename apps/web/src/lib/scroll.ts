export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Scrolls an element into view; smooth only when the viewer has not asked for reduced motion. */
export function scrollIntoViewGently(element: Element | null, block: ScrollLogicalPosition): void {
  element?.scrollIntoView?.({ block, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}
