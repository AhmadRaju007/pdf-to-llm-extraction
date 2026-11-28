import type { ValueView } from '@lomi/core';
import { serverMessage } from '@/lib/errors';
import { useReview } from '@/lib/queries';
import { notifyError, notifySuccess } from '../lib/notify';

/** Approves a value directly (no dialog) with the same toasts as the review dialog. */
export function useApproveValue(documentId: string) {
  const review = useReview(documentId);

  function approve(value: ValueView, onApproved?: () => void): void {
    review.mutate(
      { valueId: value.id, body: { decision: 'approved' } },
      {
        onSuccess: () => {
          notifySuccess(`Saved review for ${value.label}.`);
          onApproved?.();
        },
        onError: (error) => notifyError(serverMessage(error)),
      },
    );
  }

  return { approve, isApproving: review.isPending };
}
