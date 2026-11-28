import { useEffect } from 'react';
import type { ValueView } from '@lomi/core';
import { consumeScene, usePendingScene } from '../lib/scene-bus';

const SCENE_VALUE_LABEL = 'Total amount';

interface Handlers {
  /** False until the shown version is the current, extracted one. */
  ready: boolean;
  values: readonly ValueView[];
  select: (valueId: string) => void;
  openReview: (value: ValueView) => void;
  approve: (value: ValueView) => void;
}

/** Plays the outer page's scenes through app state: select Total amount, then open its dialog or approve it. */
export function useScenePlayback({ ready, values, select, openReview, approve }: Handlers): void {
  const scene = usePendingScene();
  useEffect(() => {
    if (!scene || !ready) return;
    const total = values.find((value) => value.label === SCENE_VALUE_LABEL);
    if (!total) return;
    consumeScene();
    select(total.id);
    if (scene === 'review-dialog') openReview(total);
    if (scene === 'approve-toast') approve(total);
  }, [scene, ready, values, select, openReview, approve]);
}
