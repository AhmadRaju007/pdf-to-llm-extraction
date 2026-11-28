import { useEffect, useLayoutEffect, useMemo, useState, type RefObject } from 'react';
import { layoutNotes } from '../lib/margin-layout';

const NOTE_GAP = 8;
const GAP_GROUP_SPACING = 12;
const NOTE_NUDGE = 4;

interface Measured {
  ready: boolean;
  anchors: Record<string, number>;
  heights: Record<string, number>;
  gapGroupHeight: number;
}

const NOT_MEASURED: Measured = { ready: false, anchors: {}, heights: {}, gapGroupHeight: 0 };

function sameNumbers(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

function sameMeasurement(a: Measured, b: Measured): boolean {
  return (
    a.ready === b.ready &&
    a.gapGroupHeight === b.gapGroupHeight &&
    sameNumbers(a.anchors, b.anchors) &&
    sameNumbers(a.heights, b.heights)
  );
}

function measure(column: HTMLElement, sheet: HTMLElement): Measured {
  const columnTop = column.getBoundingClientRect().top;
  const anchors: Record<string, number> = {};
  for (const anchor of sheet.querySelectorAll<HTMLElement>('[data-value-id]')) {
    const id = anchor.dataset.valueId;
    if (id) anchors[id] = Math.round(anchor.getBoundingClientRect().top - columnTop);
  }
  const heights: Record<string, number> = {};
  for (const note of column.querySelectorAll<HTMLElement>('[data-note-id]')) {
    const id = note.dataset.noteId;
    if (id) heights[id] = note.offsetHeight;
  }
  const gapGroup = column.querySelector<HTMLElement>('[data-gap-group]');
  return { ready: true, anchors, heights, gapGroupHeight: gapGroup?.offsetHeight ?? 0 };
}

interface Options {
  columnRef: RefObject<HTMLElement | null>;
  /** The element that holds the document text with its anchor spans. */
  sheetRef: RefObject<HTMLElement | null>;
  /** Changes when the set of notes changes, so the observers are attached again. */
  notesKey: string;
}

/**
 * Measures where each quote sits in the text and how tall each note is, then stacks the notes at their
 * quote's offset (pushing a note down when it would overlap the one above). Measures again when the
 * text reflows (ResizeObserver) and when fonts finish loading.
 */
export function useMarginLayout({ columnRef, sheetRef, notesKey }: Options) {
  const [measured, setMeasured] = useState<Measured>(NOT_MEASURED);

  useLayoutEffect(() => {
    const column = columnRef.current;
    const sheet = sheetRef.current;
    if (!column || !sheet) return;
    const next = measure(column, sheet);
    setMeasured((previous) => (sameMeasurement(previous, next) ? previous : next));
  });

  useEffect(() => {
    const column = columnRef.current;
    const sheet = sheetRef.current;
    if (!column || !sheet) return;
    let frame = 0;
    const remeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = measure(column, sheet);
        setMeasured((previous) => (sameMeasurement(previous, next) ? previous : next));
      });
    };
    const observer = new ResizeObserver(remeasure);
    observer.observe(sheet);
    observer.observe(column);
    for (const element of column.querySelectorAll('[data-note-id], [data-gap-group]')) observer.observe(element);
    void document.fonts?.ready.then(remeasure);
    document.fonts?.addEventListener('loadingdone', remeasure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', remeasure);
    };
  }, [columnRef, sheetRef, notesKey]);

  const minTop = measured.gapGroupHeight > 0 ? measured.gapGroupHeight + GAP_GROUP_SPACING : 0;
  const tops = useMemo(() => {
    const boxes = Object.keys(measured.anchors)
      .filter((id) => measured.heights[id] !== undefined)
      .map((id) => ({ id, anchorTop: measured.anchors[id] ?? 0, height: measured.heights[id] ?? 0 }));
    return layoutNotes(boxes, { minTop, gap: NOTE_GAP, nudge: NOTE_NUDGE });
  }, [measured, minTop]);

  const columnHeight = useMemo(() => {
    const bottoms = Object.entries(tops).map(([id, top]) => top + (measured.heights[id] ?? 0));
    return Math.max(measured.gapGroupHeight, ...bottoms);
  }, [tops, measured]);

  return { ready: measured.ready, tops, anchors: measured.anchors, columnHeight };
}
