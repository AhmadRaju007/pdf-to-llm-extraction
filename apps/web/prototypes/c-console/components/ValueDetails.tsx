import type { ValueView } from '@lomi/core';
import { GapNotice } from '@/components/GapNotice';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { CHANGE_REASON_TEXT, describeReview, GAP_CODE_HEADING } from '@/lib/labels';
import { isCorrection } from '../lib/value-text';

export type ReviewMode = 'enabled' | 'disabled' | 'hidden';

function QuoteLine({ value }: { value: ValueView }) {
  return (
    <p className="text-sm">
      <span className="text-muted-foreground">Quote: </span>
      {value.evidence ? <q className="font-mono break-words">{value.evidence}</q> : 'None'}
    </p>
  );
}

function ChangedInfo({ value }: { value: ValueView }) {
  const { changeReason, previous } = value;
  if (!changeReason) return null;
  return (
    <div className="rounded-md border border-border bg-muted p-2 text-sm" data-testid={`changed-${value.field}`}>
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
              <span className="font-mono font-medium tabular-nums break-words">{previous.value ?? 'Not found'}</span>
            )}
          </p>
          <p>Previous review: {describeReview(previous.review)}</p>
        </>
      ) : null}
    </div>
  );
}

function ReviewLine({ value }: { value: ValueView }) {
  const { review } = value;
  if (!review) return null;
  if (!isCorrection(value)) {
    return <p className="text-sm text-muted-foreground">Review: {describeReview(review)}</p>;
  }
  if (!review.note) return null;
  return <p className="text-sm text-muted-foreground">Note: {review.note}</p>;
}

interface ActionsProps {
  disabled: boolean;
  onApprove: () => void;
  onCorrect: () => void;
}

function ReviewActions({ disabled, onApprove, onCorrect }: ActionsProps) {
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      <Button size="sm" className="max-lg:h-11" disabled={disabled} aria-keyshortcuts="a" onClick={onApprove}>
        Approve
        <Kbd aria-hidden="true" className="bg-primary-foreground/20 text-primary-foreground">
          a
        </Kbd>
      </Button>
      <Button size="sm" variant="outline" className="max-lg:h-11" disabled={disabled} aria-keyshortcuts="c" onClick={onCorrect}>
        Correct
        <Kbd aria-hidden="true">c</Kbd>
      </Button>
    </div>
  );
}

interface Props {
  value: ValueView;
  reviewMode: ReviewMode;
  /** The phone shows its actions in the sticky bar instead. */
  showActions: boolean;
  approving: boolean;
  onApprove: () => void;
  onCorrect: () => void;
}

/** What a selected value shows under its row: quote, gap, change info, review line and actions. */
export function ValueDetails({ value, reviewMode, showActions, approving, onApprove, onCorrect }: Props) {
  const actionsVisible = showActions && reviewMode !== 'hidden';
  return (
    <div className="grid gap-2 px-3 pt-1 pb-3">
      {value.gap ? <GapNotice gap={value.gap} prefix={isCorrection(value) ? 'Extracted: ' : undefined} /> : <QuoteLine value={value} />}
      <ChangedInfo value={value} />
      <ReviewLine value={value} />
      {actionsVisible ? (
        <ReviewActions disabled={reviewMode === 'disabled' || approving} onApprove={onApprove} onCorrect={onCorrect} />
      ) : null}
    </div>
  );
}
