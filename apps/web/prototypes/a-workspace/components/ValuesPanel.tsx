import type { ReactNode } from 'react';
import type { ValueView } from '@lomi/core';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Kbd } from '@/components/ui/kbd';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import { ValueRow, type ReviewMode } from './ValueRow';

/** 'panel' scrolls inside a fixed-height pane (desktop); 'flow' lets the page scroll (tabs below lg). */
export type PanelLayout = 'panel' | 'flow';

/** Radix wraps scroll content in a table-display element that would grow with long unbroken text. */
export const SCROLL_CONTENT_FIX = '[&_[data-slot=scroll-area-viewport]>div]:block!';

interface Props {
  layout: PanelLayout;
  values: readonly ValueView[];
  selectedId: string | null;
  reviewMode: ReviewMode;
  isApproving: boolean;
  showShortcutHint: boolean;
  onSelect: (valueId: string) => void;
  onApprove: (value: ValueView) => void;
  onCorrect: (value: ValueView) => void;
}

function ShortcutHint() {
  return (
    <div className="hidden shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t bg-muted/50 px-4 py-2 text-xs text-muted-foreground md:flex" aria-label="Keyboard shortcuts">
      <span className="inline-flex items-center gap-1">
        <Kbd>j</Kbd>
        <Kbd>k</Kbd> move
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>a</Kbd> approve
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>c</Kbd> correct
      </span>
      <span className="inline-flex items-center gap-1">
        <Kbd>?</Kbd> all shortcuts
      </span>
    </div>
  );
}

function NeedsReviewCount({ count }: { count: number }) {
  if (count === 0) return <span className="text-sm text-muted-foreground">All reviewed</span>;
  return (
    <span className="text-sm tabular-nums">
      <span className="font-semibold text-destructive">{count}</span> need review
    </span>
  );
}

function Scrolls({ layout, children }: { layout: PanelLayout; children: ReactNode }) {
  if (layout === 'flow') return <>{children}</>;
  return <ScrollArea className={cn('min-h-0 flex-1', SCROLL_CONTENT_FIX)}>{children}</ScrollArea>;
}

export function ValuesPanel({ layout, values, selectedId, reviewMode, isApproving, showShortcutHint, onSelect, onApprove, onCorrect }: Props) {
  const needsReviewCount = values.filter((value) => value.state === 'pending').length;
  return (
    <Card className={cn('gap-0 py-0', layout === 'panel' && 'h-full')}>
      <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-2 border-b py-3">
        <CardTitle className="text-base">Values</CardTitle>
        {values.length > 0 ? <NeedsReviewCount count={needsReviewCount} /> : null}
      </CardHeader>
      <Scrolls layout={layout}>
        {values.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">No extracted values for this version.</p>
        ) : (
          <ul aria-label="Values">
            {values.map((value) => (
              <ValueRow
                key={value.id}
                value={value}
                selected={value.id === selectedId}
                reviewMode={reviewMode}
                isApproving={isApproving}
                onSelect={onSelect}
                onApprove={onApprove}
                onCorrect={onCorrect}
              />
            ))}
          </ul>
        )}
      </Scrolls>
      {showShortcutHint ? <ShortcutHint /> : null}
    </Card>
  );
}
