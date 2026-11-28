import type { ValueView } from '@lomi/core';
import { GapNotice } from '@/components/GapNotice';
import { ReviewDialog } from '@/components/ReviewDialog';
import { GapBadge, ValueStateBadge } from '@/components/ValueStateBadge';
import { CHANGE_REASON_TEXT, describeReview, GAP_CODE_HEADING } from '@/lib/labels';
import { cn } from '@/lib/utils';

interface Props {
  documentId: string;
  value: ValueView;
  selected: boolean;
  onSelect: () => void;
  /** 'hidden' on older versions (read-only), 'disabled' when the current version is not extracted. */
  reviewMode: 'enabled' | 'disabled' | 'hidden';
}

export function ValueItem({ documentId, value, selected, onSelect, reviewMode }: Props) {
  const { gap, previous, changeReason, review } = value;
  const isCorrection = review?.decision === 'corrected';
  return (
    <li
      aria-label={value.label}
      className={cn('rounded-lg border p-3', selected && 'border-primary ring-2 ring-primary/30')}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          aria-label={`Show ${value.label} in the document text`}
          className="flex-1 text-left"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{value.label}</span>
            <ValueStateBadge state={value.state} />
            {gap ? (
              // The heading is already in the notice below, so the badge says "Gap" and stays out of the reading order.
              <span aria-hidden="true">
                <GapBadge code={gap.code} label="Gap" />
              </span>
            ) : null}
          </div>
          {isCorrection ? (
            <div className="mt-1 grid gap-1 text-sm">
              <p>
                <span className="text-muted-foreground">Value: </span>
                <span className="font-mono font-semibold tabular-nums">{review.correctedValue ?? '(empty)'}</span>{' '}
                <span className="text-xs font-medium text-muted-foreground">Corrected</span>
              </p>
              {gap ? (
                <div className="text-muted-foreground">
                  <GapNotice gap={gap} prefix="Extracted: " />
                </div>
              ) : (
                <p className="text-muted-foreground tabular-nums">Extracted: {value.value}</p>
              )}
            </div>
          ) : gap ? (
            <div className="mt-1">
              <GapNotice gap={gap} />
            </div>
          ) : (
            <div className="mt-1 grid gap-1 text-sm sm:grid-cols-2">
              <p>
                <span className="text-muted-foreground">Value: </span>
                <span className="font-mono font-medium tabular-nums">{value.value}</span>
              </p>
              <p>
                <span className="text-muted-foreground">Evidence: </span>
                {value.evidence ? <q className="font-mono">{value.evidence}</q> : 'None'}
              </p>
            </div>
          )}
        </button>
        {reviewMode === 'hidden' ? null : (
          <ReviewDialog documentId={documentId} value={value} disabled={reviewMode === 'disabled'} />
        )}
      </div>
      {review && !isCorrection ? (
        <p className="mt-1 text-sm text-muted-foreground">Review: {describeReview(review)}</p>
      ) : review?.note ? (
        <p className="mt-1 text-sm text-muted-foreground">Note: {review.note}</p>
      ) : null}
      {changeReason ? (
        <div className="mt-2 rounded-md border border-border bg-muted p-2 text-sm" data-testid={`changed-${value.field}`}>
          <p className="font-medium">
            Changed{previous ? ` since v${previous.version}` : ''}: {CHANGE_REASON_TEXT[changeReason]}
          </p>
          {previous ? (
            <>
              <p>
                Previous value:{' '}
                {previous.gap ? (
                  <span className="font-medium">{GAP_CODE_HEADING[previous.gap.code]}</span>
                ) : (
                  <span className="font-mono font-medium tabular-nums">{previous.value ?? 'Not found'}</span>
                )}
              </p>
              <p>Previous review: {describeReview(previous.review)}</p>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
