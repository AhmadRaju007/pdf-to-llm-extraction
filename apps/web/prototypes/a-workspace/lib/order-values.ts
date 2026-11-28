import type { ValueView } from '@lomi/core';

/** Values that still need a review come first; registry order is kept inside each group. */
export function orderValues(values: readonly ValueView[]): ValueView[] {
  return [...values.filter((value) => value.state === 'pending'), ...values.filter((value) => value.state !== 'pending')];
}

/** The next value after `currentId` (wrapping) that still needs a review, or null. */
export function nextPendingValueId(values: readonly ValueView[], currentId: string): string | null {
  const start = values.findIndex((value) => value.id === currentId);
  for (let step = 1; step < values.length; step += 1) {
    const candidate = values[(start + step) % values.length];
    if (candidate && candidate.state === 'pending') return candidate.id;
  }
  return null;
}

/** Moves one step through the list, wrapping at both ends. With no selection, `next` picks the first and `previous` the last. */
export function stepValueId(values: readonly ValueView[], currentId: string | null, direction: 'next' | 'previous'): string | null {
  if (values.length === 0) return null;
  const index = values.findIndex((value) => value.id === currentId);
  if (index === -1) return (direction === 'next' ? values[0] : values[values.length - 1])?.id ?? null;
  const offset = direction === 'next' ? 1 : -1;
  return values[(index + offset + values.length) % values.length]?.id ?? null;
}
