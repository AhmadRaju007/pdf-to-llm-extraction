import type { ValueView } from '@lomi/core';
import { Badge } from '@/components/ui/badge';
import { GapNotice } from '@/components/GapNotice';
import { ReviewDialog } from '@/components/ReviewDialog';
import { CHANGE_REASON_TEXT, describeReview, GAP_CODE_HEADING, STATE_TEXT } from '@/lib/labels';
import { cn } from '@/lib/utils';

const STATE_VARIANT: Record<ValueView['state'], 'warning' | 'default' | 'secondary' | 'outline'> = {
  pending: 'warning',
  approved: 'default',
  corrected: 'secondary',
  carried_over: 'outline',
};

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
            <Badge variant={STATE_VARIANT[value.state]}>{STATE_TEXT[value.state]}</Badge>
          </div>
          {isCorrection ? (
            <div className="mt-1 grid gap-1 text-sm">
              <p>
                <span className="text-muted-foreground">Value: </span>
                <span className="font-semibold">{review.correctedValue ?? '(empty)'}</span>{' '}
                <span className="text-xs font-medium text-muted-foreground">Corrected</span>
              </p>
              {gap ? (
                <div className="text-muted-foreground">
                  <GapNotice gap={gap} prefix="Extracted: " />
                </div>
              ) : (
                <p className="text-muted-foreground">Extracted: {value.value}</p>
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
                <span className="font-medium">{value.value}</span>
              </p>
              <p>
                <span className="text-muted-foreground">Evidence: </span>
                {value.evidence ? <q>{value.evidence}</q> : 'None'}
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
        <div className="mt-2 rounded-md bg-muted p-2 text-sm" data-testid={`changed-${value.field}`}>
          <p className="font-medium">
            Changed{previous ? ` since v${previous.version}` : ''}: {CHANGE_REASON_TEXT[changeReason]}
          </p>
          {previous ? (
            <>
              <p>
                Previous value:{' '}
                <span className="font-medium">{previous.gap ? GAP_CODE_HEADING[previous.gap.code] : (previous.value ?? 'Not found')}</span>
              </p>
              <p>Previous review: {describeReview(previous.review)}</p>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
