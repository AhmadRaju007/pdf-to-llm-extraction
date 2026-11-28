import { ChevronRightIcon } from 'lucide-react';
import type { ValueView } from '@lomi/core';
import { cn } from '@/lib/utils';
import { hasQuote } from '../lib/notes';
import { NoteActions, type ReviewMode } from './NoteActions';
import { NoteContent } from './NoteContent';

interface ValuesListProps {
  /** Values in the order to show them: needs review first, then reading order. */
  values: readonly ValueView[];
  text: string | null;
  selectedId: string | null;
  reviewMode: ReviewMode;
  /** Show this value's quote in the document. */
  onOpenInDocument: (valueId: string) => void;
  onApprove: (value: ValueView) => void;
  onCorrect: (value: ValueView) => void;
}

interface ValueCardProps extends Omit<ValuesListProps, 'values'> {
  value: ValueView;
}

function ValueCard({ value, text, selectedId, reviewMode, onOpenInDocument, onApprove, onCorrect }: ValueCardProps) {
  const quoted = hasQuote(value, text);
  const needsReview = value.state === 'pending';
  return (
    <li
      aria-label={value.label}
      className={cn(
        'relative rounded-lg border p-4',
        needsReview ? 'bg-card' : 'bg-background',
        value.id === selectedId && 'border-primary ring-1 ring-primary/30',
      )}
    >
      {quoted ? (
        <button
          type="button"
          onClick={() => onOpenInDocument(value.id)}
          aria-label={`Show ${value.label} in the document text`}
          className="absolute inset-0 rounded-[inherit] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      ) : null}
      <div className="pointer-events-none relative">
        <NoteContent value={value} expanded />
        {quoted ? (
          <p className="mt-2 inline-flex items-center gap-1 text-xs text-primary">
            Show in the document <ChevronRightIcon className="size-3.5" aria-hidden="true" />
          </p>
        ) : null}
      </div>
      <NoteActions
        value={value}
        reviewMode={reviewMode}
        onApprove={() => onApprove(value)}
        onCorrect={() => onCorrect(value)}
        layout="touch"
      />
    </li>
  );
}

/** The values as a vertical list, for screens too narrow for margin notes. */
export function ValuesList({ values, ...rest }: ValuesListProps) {
  if (values.length === 0) {
    return <p className="text-sm text-muted-foreground">No extracted values for this version.</p>;
  }
  return (
    <ul aria-label="Values" className="grid gap-3">
      {values.map((value) => (
        <ValueCard key={value.id} value={value} {...rest} />
      ))}
    </ul>
  );
}
