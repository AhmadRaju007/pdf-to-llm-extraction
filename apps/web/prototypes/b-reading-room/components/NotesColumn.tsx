import { useRef, type RefObject } from 'react';
import type { ValueView } from '@lomi/core';
import { cn } from '@/lib/utils';
import { useMarginLayout } from '../hooks/useMarginLayout';
import { hasQuote } from '../lib/notes';
import { MarginNote } from './MarginNote';
import type { ReviewMode } from './NoteActions';

const CONNECTOR_ANCHOR_OFFSET = 11;
const CONNECTOR_NOTE_OFFSET = 18;

interface NotesColumnProps {
  /** Values in reading order. */
  values: readonly ValueView[];
  text: string | null;
  selectedId: string | null;
  reviewMode: ReviewMode;
  sheetRef: RefObject<HTMLElement | null>;
  onSelect: (valueId: string) => void;
  onApprove: (value: ValueView) => void;
  onCorrect: (value: ValueView) => void;
}

interface ConnectorProps {
  anchorY: number;
  noteTop: number;
  selected: boolean;
}

/** A 1 px line from the page edge, at the quote's height, to the note. It spans the gap beside the column. */
function Connector({ anchorY, noteTop, selected }: ConnectorProps) {
  const lineColour = selected ? 'bg-primary' : 'bg-border';
  const startY = anchorY + CONNECTOR_ANCHOR_OFFSET;
  const endY = noteTop + CONNECTOR_NOTE_OFFSET;
  const elbowHeight = Math.abs(endY - startY) + 1;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute top-0 right-full w-12">
      <div style={{ top: startY }} className={cn('absolute left-0 h-px w-6', lineColour)} />
      <div style={{ top: Math.min(startY, endY), height: elbowHeight }} className={cn('absolute left-6 w-px', lineColour)} />
      <div style={{ top: endY }} className={cn('absolute right-0 left-6 h-px', lineColour)} />
    </div>
  );
}

/** The margin column: values without a quote on top, then one note per quote at its quote's height. */
export function NotesColumn({ values, text, selectedId, reviewMode, sheetRef, onSelect, onApprove, onCorrect }: NotesColumnProps) {
  const columnRef = useRef<HTMLDivElement>(null);
  const quoted = values.filter((value) => hasQuote(value, text));
  const gaps = values.filter((value) => !hasQuote(value, text));
  const notesKey = values.map((value) => value.id).join(',');
  const { ready, tops, anchors, columnHeight } = useMarginLayout({ columnRef, sheetRef, notesKey });

  function renderNote(value: ValueView, style?: React.CSSProperties) {
    return (
      <MarginNote
        key={value.id}
        value={value}
        selected={value.id === selectedId}
        reviewMode={reviewMode}
        style={style}
        onSelect={() => onSelect(value.id)}
        onApprove={() => onApprove(value)}
        onCorrect={() => onCorrect(value)}
      />
    );
  }

  return (
    <div ref={columnRef} className="relative" style={{ minHeight: columnHeight }}>
      {gaps.length > 0 ? (
        <section data-gap-group aria-labelledby="not-in-document" className="grid gap-2">
          <h2 id="not-in-document" className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Not in the document
          </h2>
          <ul aria-label="Not in the document" className="grid gap-3">
            {gaps.map((value) => renderNote(value))}
          </ul>
        </section>
      ) : null}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0">
        {quoted
          .filter((value) => value.id in tops)
          .map((value) => (
            <Connector
              key={value.id}
              anchorY={anchors[value.id] ?? 0}
              noteTop={tops[value.id] ?? 0}
              selected={value.id === selectedId}
            />
          ))}
      </div>
      <ul aria-label="Values" className="absolute inset-x-0 top-0">
        {quoted.map((value) => {
          const placed = value.id in tops;
          const style = { top: tops[value.id] ?? 0, visibility: ready && placed ? 'visible' : 'hidden' } as const;
          return renderNote(value, style);
        })}
      </ul>
    </div>
  );
}
