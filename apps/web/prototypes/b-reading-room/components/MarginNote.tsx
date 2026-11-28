import type { CSSProperties } from 'react';
import type { ValueView } from '@lomi/core';
import { cn } from '@/lib/utils';
import { NoteActions, type ReviewMode } from './NoteActions';
import { NoteContent } from './NoteContent';

interface MarginNoteProps {
  value: ValueView;
  selected: boolean;
  reviewMode: ReviewMode;
  onSelect: () => void;
  onApprove: () => void;
  onCorrect: () => void;
  /** Absolute position inside the notes column; omit to lay the note out in the normal flow. */
  style?: CSSProperties;
}

/** One value, written beside its quote like a note in a book's margin (desktop). */
export function MarginNote({ value, selected, reviewMode, onSelect, onApprove, onCorrect, style }: MarginNoteProps) {
  const needsReview = value.state === 'pending';
  const placement = style ? 'absolute inset-x-0' : 'relative';
  return (
    <li
      aria-label={value.label}
      data-note-id={value.id}
      style={style}
      className={cn(
        'group rounded-lg border p-3 transition-colors',
        placement,
        selected && 'border-primary bg-card ring-1 ring-primary/30',
        !selected && needsReview && 'border-border bg-card',
        !selected && !needsReview && 'border-border/60 bg-background',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        aria-label={`Show ${value.label} in the document text`}
        className="absolute inset-0 rounded-[inherit] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <div className="pointer-events-none relative">
        <NoteContent value={value} expanded={selected} />
      </div>
      <NoteActions
        value={value}
        reviewMode={reviewMode}
        onApprove={onApprove}
        onCorrect={onCorrect}
        layout={selected ? 'margin-selected' : 'margin-floating'}
      />
    </li>
  );
}
