import { useEffect, useRef } from 'react';
import type { ValueView } from '@lomi/core';
import { cn } from '@/lib/utils';
import { stepValueId } from '../lib/value-order';
import { ValueDetails, type ReviewMode } from './ValueDetails';
import { VALUE_ROW_GRID, ValueSummary } from './ValueSummary';


function shouldTakeFocus(): boolean {
  const active = document.activeElement;
  if (!active || active === document.body) return true;
  return active.closest('[data-value-list]') !== null;
}

interface RowProps {
  value: ValueView;
  selected: boolean;
  reviewMode: ReviewMode;
  approving: boolean;
  onSelect: () => void;
  onApprove: () => void;
  onCorrect: () => void;
}

function ValueRow({ value, selected, reviewMode, approving, onSelect, onApprove, onCorrect }: RowProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isFirstRender = useRef(true);

  // The selection moves with j and k: move focus with it so the row is announced and in view.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (selected && shouldTakeFocus()) buttonRef.current?.focus();
  }, [selected]);

  return (
    <li aria-label={value.label} data-selected={selected} className={cn('border-b border-border', selected && 'bg-accent ring-2 ring-ring ring-inset')}>
      <button
        ref={buttonRef}
        type="button"
        data-value-row={value.id}
        aria-current={selected ? 'true' : undefined}
        tabIndex={selected ? 0 : -1}
        onClick={onSelect}
        className={cn(VALUE_ROW_GRID, 'w-full px-3 py-2 text-left min-h-11 -outline-offset-2 lg:min-h-8', !selected && 'hover:bg-muted')}
      >
        <ValueSummary value={value} />
      </button>
      {selected ? (
        <ValueDetails value={value} reviewMode={reviewMode} showActions approving={approving} onApprove={onApprove} onCorrect={onCorrect} />
      ) : null}
    </li>
  );
}

interface Props {
  values: readonly ValueView[];
  selectedId: string | null;
  reviewMode: ReviewMode;
  approving: boolean;
  onSelect: (id: string) => void;
  onApprove: (value: ValueView) => void;
  onCorrect: (value: ValueView) => void;
}

/** Values as a list with roving focus: one tab stop, arrows (and j / k) move the selection. */
export function ValueList({ values, selectedId, reviewMode, approving, onSelect, onApprove, onCorrect }: Props) {
  function handleKeyDown(event: React.KeyboardEvent) {
    if (!(event.target instanceof HTMLElement) || !event.target.matches('[data-value-row]')) return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const nextId = stepValueId(values, selectedId, event.key === 'ArrowDown' ? 1 : -1);
    if (nextId) onSelect(nextId);
  }

  if (values.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">No extracted values for this version.</p>;
  }

  return (
    <div className="@container">
      <div
        aria-hidden="true"
        className="hidden grid-cols-[minmax(0,9rem)_minmax(0,1fr)_minmax(0,8rem)] gap-x-3 border-b border-border bg-sidebar px-3 py-1.5 font-mono text-xs tracking-wide text-muted-foreground uppercase @md:grid"
      >
        <span>Field</span>
        <span>Value</span>
        <span className="text-right">State</span>
      </div>
      <ul aria-label="Values" data-value-list onKeyDown={handleKeyDown}>
        {values.map((value) => (
          <ValueRow
            key={value.id}
            value={value}
            selected={value.id === selectedId}
            reviewMode={reviewMode}
            approving={approving}
            onSelect={() => onSelect(value.id)}
            onApprove={() => onApprove(value)}
            onCorrect={() => onCorrect(value)}
          />
        ))}
      </ul>
    </div>
  );
}
