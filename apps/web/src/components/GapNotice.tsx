import type { ValueView } from '@lomi/core';
import { GAP_CODE_HEADING, GAP_CODE_TEXT } from '@/lib/labels';

type Gap = NonNullable<ValueView['gap']>;

/** Why a value is a gap: heading by code, the reason, and the rejected quote if any. */
export function GapNotice({ gap, prefix }: { gap: Gap; prefix?: string }) {
  return (
    <div className="text-sm">
      <p className="font-medium text-status-gap-foreground">
        {prefix}
        {GAP_CODE_HEADING[gap.code]}
      </p>
      <p className="text-muted-foreground">{gap.reason || GAP_CODE_TEXT[gap.code]}</p>
      {gap.rejectedEvidence ? (
        <p className="text-muted-foreground">
          Rejected quote: <q className="font-mono">{gap.rejectedEvidence}</q>
        </p>
      ) : null}
    </div>
  );
}
