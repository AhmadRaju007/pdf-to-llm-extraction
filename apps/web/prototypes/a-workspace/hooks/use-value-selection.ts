import { useState } from 'react';
import type { ValueView } from '@lomi/core';
import { nextPendingValueId, stepValueId } from '../lib/order-values';

/** Which value is selected in the list, plus the moves the keyboard shortcuts need. */
export function useValueSelection(values: readonly ValueView[]) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = values.find((value) => value.id === selectedId) ?? null;

  return {
    selectedId,
    selected,
    select: setSelectedId,
    clear: () => setSelectedId(null),
    selectNext: () => setSelectedId(stepValueId(values, selectedId, 'next')),
    selectPrevious: () => setSelectedId(stepValueId(values, selectedId, 'previous')),
    selectNextPending: (fromId: string) => {
      const nextId = nextPendingValueId(values, fromId);
      if (nextId) setSelectedId(nextId);
    },
  };
}
