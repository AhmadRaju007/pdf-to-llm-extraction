import { useRef, useState } from 'react';
import type { ReviewBody, ValueView } from '@lomi/core';
import { GapNotice } from '@/components/GapNotice';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useLastValue } from '../hooks/useLastValue';
import { useReviewActions } from '../hooks/useReviewActions';
import { TOUCH_BUTTON, TOUCH_INPUT } from '../lib/touch';
import { ResponsiveDialog } from './ResponsiveDialog';

interface ReviewDialogProps {
  documentId: string;
  /** The value under review; null keeps the dialog closed. */
  value: ValueView | null;
  onClose: () => void;
}

/** The review dialog: Dialog from md up, bottom Sheet below. Same body rules as the current app. */
export function ReviewDialog({ documentId, value, onClose }: ReviewDialogProps) {
  const correctedInputRef = useRef<HTMLInputElement>(null);
  const shownValue = useLastValue(value);

  function focusCorrectedValue(event: Event) {
    event.preventDefault();
    correctedInputRef.current?.focus();
  }

  return (
    <ResponsiveDialog
      open={value !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={shownValue ? `Review ${shownValue.label}` : 'Review'}
      description={
        shownValue ? `Current value: ${shownValue.value ?? 'Not found'}. Approve it, or enter the correct value.` : ''
      }
      onOpenAutoFocus={focusCorrectedValue}
    >
      {shownValue ? (
        <ReviewForm
          key={shownValue.id}
          documentId={documentId}
          value={shownValue}
          onClose={onClose}
          inputRef={correctedInputRef}
        />
      ) : null}
    </ResponsiveDialog>
  );
}

interface ReviewFormProps {
  documentId: string;
  value: ValueView;
  onClose: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}

function ReviewForm({ documentId, value, onClose, inputRef }: ReviewFormProps) {
  const [corrected, setCorrected] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { save, isSaving } = useReviewActions(documentId);

  function submit(decision: ReviewBody['decision']) {
    setError(null);
    const body: ReviewBody = { decision };
    if (decision === 'corrected') body.correctedValue = corrected;
    if (note.trim()) body.note = note;
    save(value, body, { onSaved: onClose, onFailed: setError });
  }

  return (
    <div className="grid gap-4">
      {value.gap ? (
        <GapNotice gap={value.gap} />
      ) : (
        <p className="text-sm">
          <span className="text-muted-foreground">Evidence: </span>
          {value.evidence ? <q className="font-mono break-words">{value.evidence}</q> : 'None'}
        </p>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`corrected-${value.id}`}>Corrected value</Label>
        <Input
          ref={inputRef}
          id={`corrected-${value.id}`}
          className={cn('font-mono', TOUCH_INPUT)}
          value={corrected}
          onChange={(event) => setCorrected(event.target.value)}
          placeholder="Only needed when correcting"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`note-${value.id}`}>Note (optional)</Label>
        <Textarea id={`note-${value.id}`} value={note} onChange={(event) => setNote(event.target.value)} />
      </div>
      {error ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" className={TOUCH_BUTTON} disabled={isSaving} onClick={() => submit('corrected')}>
          Save correction
        </Button>
        <Button className={TOUCH_BUTTON} disabled={isSaving} onClick={() => submit('approved')}>
          Approve
        </Button>
      </div>
    </div>
  );
}
