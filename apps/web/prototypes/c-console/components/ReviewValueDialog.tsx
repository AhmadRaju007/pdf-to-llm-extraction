import { useRef, useState } from 'react';
import type { ReviewBody, ValueView } from '@lomi/core';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { GapNotice } from '@/components/GapNotice';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { serverMessage } from '@/lib/errors';
import { useReview } from '@/lib/queries';
import { notifyError, notifySuccess } from '../lib/notify';
import { ResponsiveDialog } from './ResponsiveDialog';

interface FormProps {
  documentId: string;
  value: ValueView;
  onSaved: () => void;
  correctedRef: React.RefObject<HTMLInputElement | null>;
}

function isSubmitShortcut(event: React.KeyboardEvent): boolean {
  return event.key === 'Enter' && (event.metaKey || event.ctrlKey);
}

function ReviewForm({ documentId, value, onSaved, correctedRef }: FormProps) {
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
          onSaved();
        },
        onError: (caught) => {
          const message = serverMessage(caught);
          setError(message);
          notifyError(message);
        },
      },
    );
  }

  // Enter approves, unless a corrected value was typed: then it saves the correction.
  function submitByContent() {
    submit(corrected.trim() ? 'corrected' : 'approved');
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    submitByContent();
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (!isSubmitShortcut(event)) return;
    event.preventDefault();
    submitByContent();
  }

  return (
    <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="grid gap-3">
      {value.gap ? (
        <GapNotice gap={value.gap} />
      ) : (
        <p className="text-sm">
          <span className="text-muted-foreground">Evidence: </span>
          {value.evidence ? <q className="font-mono">{value.evidence}</q> : 'None'}
        </p>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`corrected-${value.id}`}>Corrected value</Label>
        <Input
          id={`corrected-${value.id}`}
          ref={correctedRef}
          value={corrected}
          className="font-mono max-lg:h-11"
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
          <AlertDescription className="text-destructive">{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" className="max-lg:h-11" disabled={review.isPending} onClick={() => submit('corrected')}>
          Save correction
        </Button>
        <Button type="submit" className="max-lg:h-11" disabled={review.isPending}>
          Approve
          <Kbd aria-hidden="true" className="bg-primary-foreground/20 text-primary-foreground">
            Enter
          </Kbd>
        </Button>
      </div>
    </form>
  );
}

interface Props {
  documentId: string;
  /** The value under review; null keeps the dialog closed. */
  value: ValueView | null;
  onClose: () => void;
}

/** The review dialog: approve the extracted value, or type the correct one. */
export function ReviewValueDialog({ documentId, value, onClose }: Props) {
  const correctedRef = useRef<HTMLInputElement>(null);

  function focusCorrectedValue(event: Event) {
    event.preventDefault();
    correctedRef.current?.focus();
  }

  return (
    <ResponsiveDialog
      open={value !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Review ${value?.label ?? ''}`}
      description={`Current value: ${value?.value ?? 'Not found'}. Approve it, or enter the correct value.`}
      onOpenAutoFocus={focusCorrectedValue}
    >
      {value ? <ReviewForm key={value.id} documentId={documentId} value={value} onSaved={onClose} correctedRef={correctedRef} /> : null}
    </ResponsiveDialog>
  );
}
