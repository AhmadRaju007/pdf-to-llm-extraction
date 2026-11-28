import { useState } from 'react';
import type { ValueView } from '@lomi/core';
import { ResponsiveDialog, ResponsiveDialogFooter } from '@/components/ResponsiveDialog';
import { GapBadge } from '@/components/ValueStateBadge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { bulkToastMessage, useBulkApprove, type BulkFailure, type BulkResult } from '@/hooks/use-bulk-approve';
import { notifyError, notifySuccess } from '@/lib/notify';
import { TOUCH_BUTTON } from '@/lib/touch';

interface DialogProps {
  documentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The pending values, in the order the panel shows them. */
  values: readonly ValueView[];
  onApproved: (approved: readonly ValueView[]) => void;
  returnFocusTarget?: () => HTMLElement | null;
}

interface FormProps {
  documentId: string;
  values: readonly ValueView[];
  onApproved: (approved: readonly ValueView[]) => void;
  onClose: () => void;
  onRunningChange: (running: boolean) => void;
}

function initialTickedIds(values: readonly ValueView[]): Set<string> {
  return new Set(values.filter((value) => value.gap === null).map((value) => value.id));
}

function changedChipText(value: ValueView): string {
  return value.previous ? `Changed since v${value.previous.version}` : 'Changed';
}

function PendingRow({ value, ticked, disabled, onToggle }: { value: ValueView; ticked: boolean; disabled: boolean; onToggle: () => void }) {
  return (
    <li>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-2.5 has-disabled:cursor-default has-focus-visible:bg-muted/60">
        <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={ticked} disabled={disabled} onChange={onToggle} />
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{value.label}</span>
            {value.changeReason ? <Badge variant="pending">{changedChipText(value)}</Badge> : null}
            {value.gap ? <GapBadge code={value.gap.code} /> : null}
          </span>
          <span className="font-mono text-sm wrap-anywhere">{value.gap ? 'No value' : value.value}</span>
          {value.evidence ? (
            <span title={value.evidence} className="truncate font-mono text-xs text-muted-foreground">
              {value.evidence}
            </span>
          ) : null}
        </span>
      </label>
    </li>
  );
}

function FailureAlert({ failures }: { failures: readonly BulkFailure[] }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>
        <p>Some values were not approved. They are still ticked.</p>
        <ul className="mt-1 grid gap-0.5">
          {failures.map((failure) => (
            <li key={failure.value.id}>
              {failure.value.label}: {failure.message}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function approveLabel(tickedCount: number, progress: { current: number; total: number } | null): string {
  if (progress) return `Approving ${progress.current} of ${progress.total}...`;
  return `Approve ${tickedCount} ${tickedCount === 1 ? 'value' : 'values'}`;
}

function BulkApproveForm({ documentId, values, onApproved, onClose, onRunningChange }: FormProps) {
  const [remaining, setRemaining] = useState<readonly ValueView[]>(values);
  const [ticked, setTicked] = useState<Set<string>>(() => initialTickedIds(values));
  const [failures, setFailures] = useState<readonly BulkFailure[]>([]);
  const { approveAll, progress, isRunning } = useBulkApprove(documentId);

  function toggle(valueId: string) {
    const next = new Set(ticked);
    if (next.has(valueId)) next.delete(valueId);
    else next.add(valueId);
    setTicked(next);
  }

  function keepFailures(result: BulkResult) {
    const approvedIds = new Set(result.approved.map((value) => value.id));
    setRemaining(remaining.filter((value) => !approvedIds.has(value.id)));
    setFailures(result.failures);
  }

  async function submit() {
    const chosen = remaining.filter((value) => ticked.has(value.id));
    setFailures([]);
    onRunningChange(true);
    const result = await approveAll(chosen);
    onRunningChange(false);

    if (result.approved.length > 0) onApproved(result.approved);
    if (result.failures.length === 0) {
      notifySuccess(bulkToastMessage(result));
      onClose();
      return;
    }
    notifyError(bulkToastMessage(result));
    keepFailures(result);
  }

  const tickedCount = remaining.filter((value) => ticked.has(value.id)).length;
  return (
    <>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <p className="text-sm tabular-nums" aria-live="polite">
            {tickedCount} of {remaining.length} selected
          </p>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className={TOUCH_BUTTON} disabled={isRunning} onClick={() => setTicked(new Set(remaining.map((value) => value.id)))}>
              Select all
            </Button>
            <Button variant="ghost" size="sm" className={TOUCH_BUTTON} disabled={isRunning} onClick={() => setTicked(new Set())}>
              Clear
            </Button>
          </div>
        </div>
        <ul aria-label="Pending values" className="max-h-[45dvh] divide-y divide-border overflow-y-auto rounded-xl border">
          {remaining.map((value) => (
            <PendingRow key={value.id} value={value} ticked={ticked.has(value.id)} disabled={isRunning} onToggle={() => toggle(value.id)} />
          ))}
        </ul>
      </div>
      {failures.length > 0 ? <FailureAlert failures={failures} /> : null}
      <ResponsiveDialogFooter>
        <Button variant="outline" className={TOUCH_BUTTON} disabled={isRunning} onClick={onClose}>
          Cancel
        </Button>
        <Button className={TOUCH_BUTTON} disabled={isRunning || tickedCount === 0} onClick={submit}>
          {approveLabel(tickedCount, progress)}
        </Button>
      </ResponsiveDialogFooter>
    </>
  );
}

/** Approves the ticked pending values one by one. Gaps start unticked so "not found" is never approved by accident. */
export function BulkApproveDialog({ documentId, open, onOpenChange, values, onApproved, returnFocusTarget }: DialogProps) {
  const [running, setRunning] = useState(false);

  function changeOpen(next: boolean) {
    if (!next && running) return;
    onOpenChange(next);
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={changeOpen}
      title="Approve pending values"
      description="Each ticked value is approved as extracted. Untick any you want to check first."
      returnFocusTarget={returnFocusTarget}
    >
      <BulkApproveForm
        documentId={documentId}
        values={values}
        onApproved={onApproved}
        onClose={() => onOpenChange(false)}
        onRunningChange={setRunning}
      />
    </ResponsiveDialog>
  );
}
