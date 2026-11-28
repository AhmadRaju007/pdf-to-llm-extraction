import type { ReactNode } from 'react';
import { CheckCheckIcon } from 'lucide-react';
import type { ValueView } from '@lomi/core';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { TOUCH_BUTTON } from '@/lib/touch';
import { cn } from '@/lib/utils';
import { ShortcutHint } from '@/components/ShortcutHint';
import { ValueRow, type ReviewMode } from '@/components/ValueRow';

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
  onApproveAll: () => void;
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

export function ValuesPanel({ layout, values, selectedId, reviewMode, isApproving, showShortcutHint, onSelect, onApprove, onCorrect, onApproveAll }: Props) {
  const needsReviewCount = values.filter((value) => value.state === 'pending').length;
  const showApproveAll = reviewMode === 'enabled' && needsReviewCount > 0;
  return (
    <Card className={cn('gap-0 py-0', layout === 'panel' && 'h-full')}>
      <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-2 border-b py-3">
        <CardTitle className="text-base">Values</CardTitle>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          {values.length > 0 ? <NeedsReviewCount count={needsReviewCount} /> : null}
          {showApproveAll ? (
            <Button variant="outline" size="sm" className={`${TOUCH_BUTTON} scroll-mt-24`} data-bulk-approve-trigger onClick={onApproveAll}>
              <CheckCheckIcon aria-hidden="true" /> Approve all pending
            </Button>
          ) : null}
        </div>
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
