import type { ValueView } from '@lomi/core';
import { GapNotice } from '@/components/GapNotice';
import { GapBadge, ValueStateBadge } from '@/components/ValueStateBadge';
import { CHANGE_REASON_TEXT, describeReview, GAP_CODE_HEADING } from '@/lib/labels';
import { cn } from '@/lib/utils';

interface NoteContentProps {
  value: ValueView;
  /** Adds the change reason, the previous review and the review line. */
  expanded: boolean;
}

function previousValueText(previous: NonNullable<ValueView['previous']>): string {
  if (previous.gap) return GAP_CODE_HEADING[previous.gap.code];
  return previous.value ?? 'Not found';
}

function ValueLine({ value }: { value: ValueView }) {
  const { gap, review } = value;
  if (review?.decision === 'corrected') {
    return (
      <div className="grid gap-0.5">
        <p>
          <span className="font-mono font-semibold tabular-nums break-words">{review.correctedValue ?? '(empty)'}</span>{' '}
          <span className="text-xs font-medium text-muted-foreground">Corrected</span>
        </p>
        {gap ? (
          <GapNotice gap={gap} prefix="Extracted: " />
        ) : (
          <p className="text-xs text-muted-foreground">
            Extracted: <span className="font-mono tabular-nums break-words">{value.value}</span>
          </p>
        )}
      </div>
    );
  }
  if (gap) return <GapNotice gap={gap} />;
  return <p className="font-mono font-medium tabular-nums break-words">{value.value}</p>;
}

function ChangeLines({ value, expanded }: NoteContentProps) {
  const { changeReason, previous } = value;
  if (!changeReason) return null;
  return (
    <div className="grid gap-0.5 text-xs text-muted-foreground">
      {previous ? (
        <p>
          was <span className="font-mono tabular-nums break-words">{previousValueText(previous)}</span>
        </p>
      ) : null}
      {expanded ? (
        <>
          <p>{CHANGE_REASON_TEXT[changeReason]}</p>
          {previous ? <p>Previous review: {describeReview(previous.review)}</p> : null}
        </>
      ) : null}
    </div>
  );
}

function ReviewLine({ value }: { value: ValueView }) {
  const { review } = value;
  if (!review) return null;
  if (review.decision === 'corrected') {
    return review.note ? <p className="text-xs text-muted-foreground">Note: {review.note}</p> : null;
  }
  return <p className="text-xs text-muted-foreground">Review: {describeReview(review)}</p>;
}

/** Reviewed values with nothing special to say fit on one row, so they take little room in the margin. */
function isQuietReviewed(value: ValueView, expanded: boolean): boolean {
  if (expanded || value.state === 'pending' || value.gap || value.changeReason) return false;
  return value.review?.decision !== 'corrected';
}

function QuietNote({ value }: { value: ValueView }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <span className="font-medium">{value.label}</span>
      <ValueStateBadge state={value.state} />
      <span className="font-mono tabular-nums break-words">{value.value}</span>
    </div>
  );
}

/** What a margin note says about one value. Values that still need a review read stronger. */
export function NoteContent({ value, expanded }: NoteContentProps) {
  const needsReview = value.state === 'pending';
  if (isQuietReviewed(value, expanded)) return <QuietNote value={value} />;
  return (
    <div className={cn('grid gap-1.5 text-sm', needsReview ? 'text-foreground' : 'text-muted-foreground')}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{value.label}</span>
        <ValueStateBadge state={value.state} />
        {value.gap ? (
          // The heading is already in the notice below, so the badge says "Gap" and stays out of the reading order.
          <span aria-hidden="true">
            <GapBadge code={value.gap.code} label="Gap" />
          </span>
        ) : null}
      </div>
      <ValueLine value={value} />
      <ChangeLines value={value} expanded={expanded} />
      {expanded ? <ReviewLine value={value} /> : null}
    </div>
  );
}
