import type { ReviewBody, ValueView } from '@lomi/core';
import { serverMessage } from '@/lib/errors';
import { useReview } from '@/lib/queries';
import { notifyError, notifySuccess } from '../lib/notify';

interface SaveOptions {
  onSaved?: () => void;
  onFailed?: (message: string) => void;
}

/** Saves a review through the real mutation and shows the same toasts as the current app. */
export function useReviewActions(documentId: string) {
  const review = useReview(documentId);

  function save(value: ValueView, body: ReviewBody, options: SaveOptions = {}) {
    review.mutate(
      { valueId: value.id, body },
      {
        onSuccess: () => {
          notifySuccess(`Saved review for ${value.label}.`);
          options.onSaved?.();
        },
        onError: (error) => {
          const message = serverMessage(error);
          notifyError(message);
          options.onFailed?.(message);
        },
      },
    );
  }

  function approve(value: ValueView, options: SaveOptions = {}) {
    save(value, { decision: 'approved' }, options);
  }

  return { approve, save, isSaving: review.isPending };
}
