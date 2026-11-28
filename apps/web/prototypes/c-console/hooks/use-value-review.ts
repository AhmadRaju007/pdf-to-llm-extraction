import { useState } from 'react';
import type { ValueView } from '@lomi/core';
import { serverMessage } from '@/lib/errors';
import { useReview } from '@/lib/queries';
import { notifyError, notifyInfo, notifySuccess } from '../lib/notify';
import { nextPendingValueId, stepValueId } from '../lib/value-order';

interface Options {
  documentId: string;
  /** The values in display order (needs-review first). */
  values: readonly ValueView[];
  /** Approve and correct are allowed only on the current, extracted version. */
  canReview: boolean;
}

/** Selection, approving and the correction dialog for the values of one document version. */
export function useValueReview({ documentId, values, canReview }: Options) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const review = useReview(documentId);

  const selected = values.find((value) => value.id === selectedId) ?? values[0] ?? null;
  const correcting = values.find((value) => value.id === correctingId) ?? null;

  function selectValue(id: string) {
    setSelectedId(id);
  }

  function stepSelection(step: 1 | -1) {
    const nextId = stepValueId(values, selected?.id ?? null, step);
    if (nextId) setSelectedId(nextId);
  }

  function advanceFrom(target: ValueView) {
    const nextId = nextPendingValueId(values, target.id);
    if (nextId) {
      setSelectedId(nextId);
      return;
    }
    notifyInfo('All values reviewed. Press ] for the next document.');
  }

  function approveValue(target: ValueView | null = selected) {
    if (!canReview || !target || review.isPending) return;
    review.mutate(
      { valueId: target.id, body: { decision: 'approved' } },
      {
        onSuccess: () => {
          notifySuccess(`Saved review for ${target.label}.`);
          advanceFrom(target);
        },
        onError: (error) => notifyError(serverMessage(error)),
      },
    );
  }

  function openCorrection(target: ValueView | null = selected) {
    if (!canReview || !target) return;
    setSelectedId(target.id);
    setCorrectingId(target.id);
  }

  return {
    selected,
    correcting,
    isApproving: review.isPending,
    selectValue,
    stepSelection,
    approveValue,
    openCorrection,
    closeCorrection: () => setCorrectingId(null),
  };
}

export type ValueReview = ReturnType<typeof useValueReview>;
