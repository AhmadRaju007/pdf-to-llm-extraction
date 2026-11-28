import { useEffect } from 'react';
import type { ValueView } from '@lomi/core';
import { clearPendingScene, readPendingScene, subscribeToScenes } from '../lib/scenes';
import type { ValueReview } from './use-value-review';

interface Options {
  documentId: string;
  values: readonly ValueView[];
  review: ValueReview;
  canReview: boolean;
}

const SCENE_VALUE_LABEL = 'Total amount';

/**
 * Performs the outer page's scenes through the app's own state: select Total amount on the invoice, then open
 * its review dialog or approve it through the real mutation.
 */
export function useSceneActions({ documentId, values, review, canReview }: Options): void {
  const { openCorrection, approveValue, selectValue } = review;

  useEffect(() => {
    function perform() {
      const scene = readPendingScene();
      if (!scene || !canReview || documentId !== 'doc-invoice-001') return;
      const target = values.find((value) => value.label === SCENE_VALUE_LABEL);
      if (!target) return;
      clearPendingScene();
      selectValue(target.id);
      if (scene === 'review-dialog') openCorrection(target);
      if (scene === 'approve-toast') approveValue(target);
    }
    perform();
    return subscribeToScenes(perform);
  }, [documentId, values, canReview, openCorrection, approveValue, selectValue]);
}
