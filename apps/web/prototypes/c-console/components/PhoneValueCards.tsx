import type { ValueView } from '@lomi/core';
import { cn } from '@/lib/utils';
import { ValueDetails, type ReviewMode } from './ValueDetails';
import { VALUE_ROW_GRID, ValueSummary } from './ValueSummary';

interface Props {
  values: readonly ValueView[];
  selectedId: string | null;
  reviewMode: ReviewMode;
  /** Tapping a card selects it and shows its quote in the document. */
  onOpen: (id: string) => void;
}

/** Phone: the values as cards, the selected one expanded. Actions live in the sticky bar. */
export function PhoneValueCards({ values, selectedId, reviewMode, onOpen }: Props) {
  if (values.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">No extracted values for this version.</p>;
  }
  return (
    <ul aria-label="Values" className="grid gap-2 p-4 pt-1">
      {values.map((value) => {
        const selected = value.id === selectedId;
        return (
          <li key={value.id} aria-label={value.label} className={cn('rounded-lg border border-border bg-card', selected && 'border-ring bg-accent ring-2 ring-ring')}>
            <button type="button" aria-current={selected ? 'true' : undefined} onClick={() => onOpen(value.id)} className="@container block w-full min-h-11 rounded-lg text-left">
              <span className={cn(VALUE_ROW_GRID, 'p-3')}>
                <ValueSummary value={value} />
              </span>
            </button>
            {selected ? (
              <ValueDetails value={value} reviewMode={reviewMode} showActions={false} approving={false} onApprove={() => undefined} onCorrect={() => undefined} />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
