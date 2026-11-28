import { useState, type FormEvent } from 'react';
import { DOCUMENT_TYPES, type DocumentType } from '@lomi/core';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { serverMessage } from '@/lib/errors';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { useUploadDocument } from '@/lib/queries';
import { notifyError, notifySuccess } from '../lib/notify';
import { TOUCH_BUTTON, TOUCH_INPUT, TOUCH_SELECT } from '../lib/touch';
import { cn } from '@/lib/utils';
import { ResponsiveDialogFooter } from './ResponsiveDialog';

const FORM_ID = 'upload-document-form';

/** The upload form (same fields and behaviour as the current app), meant to sit inside a ResponsiveDialog. */
export function UploadDocumentForm({ onUploaded }: { onUploaded: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState<DocumentType | ''>('');
  const [title, setTitle] = useState('');
  const upload = useUploadDocument();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || !type) return;
    const form = new FormData();
    form.append('file', file);
    form.append('type', type);
    if (title.trim()) form.append('title', title.trim());
    upload.mutate(form, {
      onSuccess: () => {
        notifySuccess('Document uploaded and queued for extraction.');
        onUploaded();
      },
      onError: (error) => notifyError(serverMessage(error)),
    });
  }

  return (
    <>
      <form id={FORM_ID} onSubmit={submit} className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="upload-file">PDF file</Label>
          <Input
            id="upload-file"
            type="file"
            accept="application/pdf,.pdf"
            className={TOUCH_INPUT}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="upload-type">Document type</Label>
          <Select value={type} onValueChange={(value) => setType(value as DocumentType)}>
            <SelectTrigger id="upload-type" className={cn('w-full', TOUCH_SELECT)}>
              <SelectValue placeholder="Choose a type" />
            </SelectTrigger>
            <SelectContent>
              {DOCUMENT_TYPES.map((documentType) => (
                <SelectItem key={documentType} value={documentType} className="min-h-11 lg:min-h-0">
                  {DOCUMENT_TYPE_LABELS[documentType]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="upload-title">Title (optional)</Label>
          <Input id="upload-title" className={TOUCH_INPUT} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} />
        </div>
      </form>
      <ResponsiveDialogFooter>
        <Button type="submit" form={FORM_ID} className={TOUCH_BUTTON} disabled={!file || !type || upload.isPending}>
          Upload document
        </Button>
      </ResponsiveDialogFooter>
    </>
  );
}
