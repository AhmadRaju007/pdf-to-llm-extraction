import type { ValueView } from '@lomi/core';
import { Badge, type StatusVariant } from '@/components/ui/badge';
import { GAP_CODE_HEADING, STATE_TEXT } from '@/lib/labels';

type ReviewState = ValueView['state'];
type GapCode = NonNullable<ValueView['gap']>['code'];

const STATE_VARIANT: Record<ReviewState, StatusVariant> = {
  pending: 'pending',
  approved: 'approved',
  corrected: 'corrected',
  carried_over: 'carried-over',
};

export function ValueStateBadge({ state, className }: { state: ReviewState; className?: string }) {
  return (
    <Badge variant={STATE_VARIANT[state]} className={className}>
      {STATE_TEXT[state]}
    </Badge>
  );
}

interface GapBadgeProps {
  code: GapCode;
  /** Replaces the heading text, for places where the heading is already shown next to the badge. */
  label?: string;
  className?: string;
}

export function GapBadge({ code, label, className }: GapBadgeProps) {
  return (
    <Badge variant="gap" className={className}>
      {label ?? GAP_CODE_HEADING[code]}
    </Badge>
  );
}
