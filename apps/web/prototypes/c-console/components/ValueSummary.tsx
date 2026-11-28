import type { ValueView } from '@lomi/core';
import { ValueStateBadge, GapBadge } from '@/components/ValueStateBadge';
import { changeHint, extractedText, isCorrection } from '../lib/value-text';

/** Grid for the summary cells: two lines in a narrow pane, field / value / state columns in a wide one. */
export const VALUE_ROW_GRID =
  'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 text-sm @md:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_minmax(0,8rem)]';

function ValueText({ value }: { value: ValueView }) {
  const { review } = value;
  if (review && isCorrection(value)) {
    return (
      <div className="min-w-0">
        <p className="break-words">
          <span className="font-mono font-semibold tabular-nums">{review.correctedValue ?? '(empty)'}</span>{' '}
          <span className="text-xs font-medium text-status-corrected-foreground">Corrected</span>
        </p>
        <p className="text-xs break-words text-muted-foreground">
          Extracted: <span className="font-mono">{extractedText(value)}</span>
        </p>
      </div>
    );
  }
  if (value.gap) return <p className="text-muted-foreground">No value</p>;
  return <p className="font-mono font-medium tabular-nums break-words">{value.value ?? 'Not found'}</p>;
}

/** The three cells of a value row: field label, value (with change hint) and state badges. */
export function ValueSummary({ value }: { value: ValueView }) {
  const hint = changeHint(value);
  return (
    <>
      <span className="font-medium break-words @md:self-start">{value.label}</span>
      <div className="col-span-2 row-start-2 min-w-0 @md:col-span-1 @md:row-start-auto">
        <ValueText value={value} />
        {hint ? <p className="text-xs break-words text-muted-foreground">{hint}</p> : null}
      </div>
      <span className="col-start-2 row-start-1 flex flex-wrap items-center justify-end gap-1 @md:col-start-auto @md:row-start-auto">
        <ValueStateBadge state={value.state} />
        {value.gap ? (
          // The heading is already in the notice under the row, so keep the badge out of the reading order.
          <span aria-hidden="true">
            <GapBadge code={value.gap.code} />
          </span>
        ) : null}
      </span>
    </>
  );
}
