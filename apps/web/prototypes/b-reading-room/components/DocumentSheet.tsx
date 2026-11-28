import type { MouseEvent, RefObject } from 'react';
import type { ValueView } from '@lomi/core';
import { buildSegments, type TextSegment } from '../lib/text-segments';
import { cn } from '@/lib/utils';

interface DocumentSheetProps {
  text: string | null;
  values: readonly ValueView[];
  selectedId: string | null;
  /** Called with the value whose quote was clicked or tapped. */
  onQuoteClick: (valueId: string) => void;
  textRef?: RefObject<HTMLPreElement | null>;
  /** Shown in the running head of the page, for example "v2". */
  versionLabel: string;
}

interface SegmentViewProps {
  segment: TextSegment;
  needsReviewIds: ReadonlySet<string>;
}

function QuoteText({ segment, needsReviewIds }: SegmentViewProps) {
  if (segment.ownerId === null) return segment.text;
  if (segment.highlighted) {
    return (
      <mark data-quote-for={segment.ownerId} className="cursor-pointer rounded-sm box-decoration-clone">
        {segment.text}
      </mark>
    );
  }
  const needsReview = needsReviewIds.has(segment.ownerId);
  return (
    <span
      data-quote-for={segment.ownerId}
      className={cn(
        'cursor-pointer underline decoration-dotted decoration-2 underline-offset-4',
        needsReview ? 'decoration-primary/60' : 'decoration-border',
      )}
    >
      {segment.text}
    </span>
  );
}

function SegmentView({ segment, needsReviewIds }: SegmentViewProps) {
  return (
    <>
      {segment.anchorIds.map((id) => (
        <span key={id} data-value-id={id} className="scroll-mt-40" />
      ))}
      <QuoteText segment={segment} needsReviewIds={needsReviewIds} />
    </>
  );
}

/**
 * The page: the parsed text of the document in a quiet sheet. Every value's quote gets an invisible
 * anchor at its start (the margin notes line up with these) and a dotted underline; the selected
 * value's quote is highlighted.
 */
export function DocumentSheet({ text, values, selectedId, onQuoteClick, textRef, versionLabel }: DocumentSheetProps) {
  if (text === null) {
    return (
      <section aria-label="Document" className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
        No parsed text for this version yet.
      </section>
    );
  }

  const segments = buildSegments(text, values, selectedId);
  const needsReviewIds = new Set(values.filter((value) => value.state === 'pending').map((value) => value.id));

  function handleClick(event: MouseEvent<HTMLPreElement>) {
    const quote = (event.target as HTMLElement).closest<HTMLElement>('[data-quote-for]');
    if (quote?.dataset.quoteFor) onQuoteClick(quote.dataset.quoteFor);
  }

  return (
    <section aria-label="Document" className="rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-4 border-b px-5 py-3 text-xs text-muted-foreground md:px-8 xl:px-10">
        <span>Text of the PDF</span>
        <span className="font-mono tabular-nums">{versionLabel}</span>
      </div>
      <pre
        ref={textRef}
        aria-label="Parsed document text"
        onClick={handleClick}
        className="p-5 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap text-card-foreground md:p-8 xl:p-10"
      >
        {segments.map((segment) => (
          <SegmentView key={segment.key} segment={segment} needsReviewIds={needsReviewIds} />
        ))}
      </pre>
    </section>
  );
}
