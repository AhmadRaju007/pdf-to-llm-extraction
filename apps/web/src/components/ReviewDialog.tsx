import { useState } from 'react';
import type { ReviewBody, ValueView } from '@lomi/core';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { GapNotice } from '@/components/GapNotice';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { serverMessage } from '@/lib/errors';
import { useReview } from '@/lib/queries';

interface Props {
  documentId: string;
  value: ValueView;
  disabled: boolean;
}

export function ReviewDialog({ documentId, value, disabled }: Props) {
  const [open, setOpen] = useState(false);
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
          toast.success(`Saved review for ${value.label}.`);
          setOpen(false);
          setCorrected('');
          setNote('');
        },
        onError: (e) => {
          const message = serverMessage(e);
          setError(message);
          toast.error(message);
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={disabled} aria-label={`Review ${value.label}`}>
          Review
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Review {value.label}</DialogTitle>
          <DialogDescription>
            Current value: {value.value ?? 'Not found'}. Approve it, or enter the correct value.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {value.gap ? (
            <GapNotice gap={value.gap} />
          ) : (
            <p className="text-sm">
              <span className="text-muted-foreground">Evidence: </span>
              {value.evidence ? <q>{value.evidence}</q> : 'None'}
            </p>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor={`corrected-${value.id}`}>Corrected value</Label>
            <Input
              id={`corrected-${value.id}`}
              value={corrected}
              onChange={(e) => setCorrected(e.target.value)}
              placeholder="Only needed when correcting"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`note-${value.id}`}>Note (optional)</Label>
            <Textarea id={`note-${value.id}`} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={review.isPending} onClick={() => submit('corrected')}>
            Save correction
          </Button>
          <Button disabled={review.isPending} onClick={() => submit('approved')}>
            Approve
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
