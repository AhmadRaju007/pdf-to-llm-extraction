import { useEffect } from 'react';
import type { ValueView } from '@lomi/core';
import { consumeScene, SCENE_MAX_AGE_MS, usePendingScene } from '../scenes';

interface SceneActions {
  values: readonly ValueView[];
  enabled: boolean;
  onSelect: (valueId: string) => void;
  onOpenReview: (value: ValueView) => void;
  onApprove: (value: ValueView) => void;
}

/**
 * Performs the outer page's "review-dialog" and "approve-toast" scenes on the invoice: select Total
 * amount, then open its review dialog or approve it through the real mutation. A scene waits until a
 * page that has a Total amount is open.
 */
export function useSceneActions({ values, enabled, onSelect, onOpenReview, onApprove }: SceneActions): void {
  const scene = usePendingScene();

  useEffect(() => {
    if (!scene || !enabled) return;
    if (Date.now() - scene.requestedAt > SCENE_MAX_AGE_MS) {
      consumeScene();
      return;
    }
    const total = values.find((value) => value.field === 'total_amount');
    if (!total) return;
    consumeScene();
    onSelect(total.id);
    if (scene.name === 'review-dialog') onOpenReview(total);
    else onApprove(total);
  }, [scene, enabled, values, onSelect, onOpenReview, onApprove]);
}
