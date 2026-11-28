function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Scrolls a value's quote (or, for a value without one, its note) to the middle of the screen. */
export function scrollToValue(valueId: string): void {
  const id = CSS.escape(valueId);
  const target = document.querySelector(`[data-value-id="${id}"]`) ?? document.querySelector(`[data-note-id="${id}"]`);
  target?.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}
