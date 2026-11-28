export interface NoteBox {
  id: string;
  /** Vertical offset of the note's quote, from the top of the notes column. */
  anchorTop: number;
  height: number;
}

interface LayoutOptions {
  /** Smallest top for any note (room for the "Not in the document" group above the notes). */
  minTop: number;
  /** Space kept between two stacked notes. */
  gap: number;
  /** Notes start slightly above their quote's line so their first row lines up with it. */
  nudge: number;
}

/**
 * Places notes top to bottom at their quote's offset. A note that would overlap the previous one is
 * pushed down below it. Returns the top of each note by id.
 */
export function layoutNotes(boxes: readonly NoteBox[], options: LayoutOptions): Record<string, number> {
  const ordered = boxes.toSorted((a, b) => a.anchorTop - b.anchorTop);
  const tops: Record<string, number> = {};
  let previousBottom = Number.NEGATIVE_INFINITY;
  for (const box of ordered) {
    const wanted = Math.max(box.anchorTop - options.nudge, options.minTop);
    const top = Math.max(wanted, previousBottom + options.gap);
    tops[box.id] = top;
    previousBottom = top + box.height;
  }
  return tops;
}
