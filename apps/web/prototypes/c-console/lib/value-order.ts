import type { ValueView } from '@lomi/core';

/** Values that still need a review come first; registry order is kept inside each group. */
export function orderValues(values: readonly ValueView[]): ValueView[] {
  return [...values.filter((value) => value.state === 'pending'), ...values.filter((value) => value.state !== 'pending')];
}

/** The value `step` places after the current one, wrapping at both ends. */
export function stepValueId(values: readonly ValueView[], currentId: string | null, step: 1 | -1): string | null {
  if (values.length === 0) return null;
  const currentIndex = values.findIndex((value) => value.id === currentId);
  if (currentIndex === -1) return values[step === 1 ? 0 : values.length - 1]?.id ?? null;
  return values[(currentIndex + step + values.length) % values.length]?.id ?? null;
}

/** The nearest value after the current one that still needs a review (wrapping), or null when none is left. */
export function nextPendingValueId(values: readonly ValueView[], currentId: string): string | null {
  const currentIndex = values.findIndex((value) => value.id === currentId);
  for (let offset = 1; offset < values.length; offset += 1) {
    const candidate = values[(currentIndex + offset) % values.length];
    if (candidate && candidate.state === 'pending') return candidate.id;
  }
  return null;
}
