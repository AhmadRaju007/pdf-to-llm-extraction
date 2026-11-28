import { useState } from 'react';
import type { ReviewBody, ValueView } from '@lomi/core';
import { GapNotice } from '@/components/GapNotice';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { serverMessage } from '@/lib/errors';
import { useReview } from '@/lib/queries';
import { notifyError, notifySuccess } from '@/lib/notify';
import { TOUCH_BUTTON, TOUCH_INPUT } from '@/lib/touch';
import { ResponsiveDialog, ResponsiveDialogFooter } from '@/components/ResponsiveDialog';

const CORRECTED_INPUT_ID = 'review-corrected-value';

interface Props {
  documentId: string;
  value: ValueView;
  onDone: () => void;
}

function Evidence({ value }: { value: ValueView }) {
  if (value.gap) return <GapNotice gap={value.gap} />;
  return (
    <p className="text-sm">
      <span className="text-muted-foreground">Evidence: </span>
      {value.evidence ? <q className="font-mono text-xs wrap-anywhere">{value.evidence}</q> : 'None'}
    </p>
  );
}

function ReviewForm({ documentId, value, onDone }: Props) {
  const [corrected, setCorrected] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const review = useReview(documentId);

  function submit(decision: ReviewBody['decision']) {
    setError(null);
    const body: ReviewBody = { decision };
    if (decision === 'corrected') body.correctedValue = corrected;
    if (note.trim()) body.note = note;
    review.mutate(
      { valueId: value.id, body },
      {
        onSuccess: () => {
          notifySuccess(`Saved review for ${value.label}.`);
          onDone();
        },
        onError: (mutationError) => {
          const message = serverMessage(mutationError);
          setError(message);
          notifyError(message);
        },
      },
    );
  }

  return (
    <>
      <div className="grid gap-3">
        <Evidence value={value} />
        <div className="grid gap-1.5">
          <Label htmlFor={CORRECTED_INPUT_ID}>Corrected value</Label>
          <Input
            id={CORRECTED_INPUT_ID}
            className={TOUCH_INPUT}
            value={corrected}
            onChange={(event) => setCorrected(event.target.value)}
            placeholder="Only needed when correcting"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="review-note">Note (optional)</Label>
          <Textarea id="review-note" value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
      <ResponsiveDialogFooter>
        <Button variant="outline" className={TOUCH_BUTTON} disabled={review.isPending} onClick={() => submit('corrected')}>
          Save correction
        </Button>
        <Button className={TOUCH_BUTTON} disabled={review.isPending} onClick={() => submit('approved')}>
          Approve
        </Button>
      </ResponsiveDialogFooter>
    </>
  );
}

interface DialogProps {
  documentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: ValueView;
  returnFocusTarget?: () => HTMLElement | null;
}

/** Approve a value or enter the correct one. Focus starts in "Corrected value". */
export function ReviewValueDialog({ documentId, open, onOpenChange, value, returnFocusTarget }: DialogProps) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Review ${value.label}`}
      description={`Current value: ${value.value ?? 'Not found'}. Approve it, or enter the correct value.`}
      initialFocusId={CORRECTED_INPUT_ID}
      returnFocusTarget={returnFocusTarget}
    >
      <ReviewForm documentId={documentId} value={value} onDone={() => onOpenChange(false)} />
    </ResponsiveDialog>
  );
}
