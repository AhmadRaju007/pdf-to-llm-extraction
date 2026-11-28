import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { CheckIcon, PenLineIcon } from 'lucide-react';
import type { ValueView } from '@lomi/core';
import { GapNotice } from '@/components/GapNotice';
import { GapBadge, ValueStateBadge } from '@/components/ValueStateBadge';
import { Button } from '@/components/ui/button';
import { CHANGE_REASON_TEXT, describeReview, GAP_CODE_HEADING } from '@/lib/labels';
import { cn } from '@/lib/utils';
import { scrollIntoViewGently } from '@/lib/scroll';

/** 'hidden' on older versions (read-only), 'disabled' while the current version is not extracted. */
export type ReviewMode = 'enabled' | 'disabled' | 'hidden';

interface Props {
  value: ValueView;
  selected: boolean;
  reviewMode: ReviewMode;
  isApproving: boolean;
  onSelect: (valueId: string) => void;
  onApprove: (value: ValueView) => void;
  onCorrect: (value: ValueView) => void;
}

const INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, [role="combobox"]';
const ACTION_BUTTON = 'h-11 px-4 max-lg:text-sm lg:h-7 lg:px-2.5';

function Quote({ text }: { text: string }) {
  return <q className="font-mono text-xs text-muted-foreground wrap-anywhere">{text}</q>;
}

function ExtractedValue({ value }: { value: ValueView }) {
  if (value.gap) return <GapNotice gap={value.gap} />;
  return (
    <div className="grid gap-1">
      <p className="font-mono text-sm font-medium tabular-nums wrap-anywhere">{value.value}</p>
      {value.evidence ? <Quote text={value.evidence} /> : <p className="text-xs text-muted-foreground">Evidence: None</p>}
    </div>
  );
}

function CorrectedValue({ value, correctedValue }: { value: ValueView; correctedValue: string | null }) {
  return (
    <div className="grid gap-1">
      <p className="flex flex-wrap items-baseline gap-2">
        <span className="font-mono text-sm font-semibold tabular-nums wrap-anywhere">{correctedValue ?? '(empty)'}</span>
        <span className="rounded-sm bg-status-corrected px-1.5 text-xs font-medium text-status-corrected-foreground">Corrected</span>
      </p>
      {value.gap ? (
        <div className="text-muted-foreground">
          <GapNotice gap={value.gap} prefix="Extracted: " />
        </div>
      ) : (
        <p className="font-mono text-xs text-muted-foreground tabular-nums wrap-anywhere">Extracted: {value.value}</p>
      )}
    </div>
  );
}

function ChangedBox({ value }: { value: ValueView }) {
  const { changeReason, previous } = value;
  if (!changeReason) return null;
  return (
    <div className="rounded-md border border-border bg-muted p-2 text-sm text-foreground" data-testid={`changed-${value.field}`}>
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
              <span className="font-mono font-medium tabular-nums wrap-anywhere">{previous.value ?? 'Not found'}</span>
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
  if (review.decision !== 'corrected') return <p className="text-sm text-muted-foreground">Review: {describeReview(review)}</p>;
  if (!review.note) return null;
  return <p className="text-sm text-muted-foreground">Note: {review.note}</p>;
}

function RowActions({ value, disabled, onApprove, onCorrect }: { value: ValueView; disabled: boolean; onApprove: (value: ValueView) => void; onCorrect: (value: ValueView) => void }) {
  return (
    <div className="flex justify-end gap-2">
      <Button size="sm" variant="outline" className={ACTION_BUTTON} disabled={disabled} aria-label={`Approve ${value.label}`} onClick={() => onApprove(value)}>
        <CheckIcon aria-hidden="true" /> Approve
      </Button>
      <Button size="sm" variant="outline" className={ACTION_BUTTON} disabled={disabled} aria-label={`Correct ${value.label}`} onClick={() => onCorrect(value)}>
        <PenLineIcon aria-hidden="true" /> Correct
      </Button>
    </div>
  );
}

export function ValueRow({ value, selected, reviewMode, isApproving, onSelect, onApprove, onCorrect }: Props) {
  const rowRef = useRef<HTMLLIElement>(null);
  const { gap, review } = value;

  useEffect(() => {
    if (selected) scrollIntoViewGently(rowRef.current, 'nearest');
  }, [selected]);

  function selectFromClick(event: MouseEvent) {
    if ((event.target as Element).closest(INTERACTIVE_SELECTOR)) return;
    onSelect(value.id);
  }

  function selectFromKeyboard(event: KeyboardEvent) {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect(value.id);
  }

  return (
    <li
      ref={rowRef}
      aria-label={value.label}
      data-value-id={value.id}
      aria-current={selected ? 'true' : undefined}
      tabIndex={0}
      onClick={selectFromClick}
      onKeyDown={selectFromKeyboard}
      className={cn(
        'grid cursor-pointer gap-2 border-b px-4 py-3 outline-none last:border-b-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        selected ? 'bg-accent ring-2 ring-ring ring-inset' : 'hover:bg-muted/60',
      )}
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
      {review?.decision === 'corrected' ? <CorrectedValue value={value} correctedValue={review.correctedValue} /> : <ExtractedValue value={value} />}
      <ReviewLine value={value} />
      <ChangedBox value={value} />
      {reviewMode === 'hidden' ? null : (
        <RowActions value={value} disabled={reviewMode === 'disabled' || isApproving} onApprove={onApprove} onCorrect={onCorrect} />
      )}
    </li>
  );
}
