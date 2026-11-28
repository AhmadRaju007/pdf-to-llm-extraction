import { useState } from 'react';
import { UploadIcon } from 'lucide-react';
import { DOCUMENT_TYPES } from '@lomi/core';
import type { DocumentType } from '@lomi/core';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { serverMessage } from '@/lib/errors';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { useUploadDocument } from '@/lib/queries';
import { notifyError, notifySuccess } from '../lib/notify';
import { ResponsiveDialog } from './ResponsiveDialog';

const TOUCH_INPUT = 'max-lg:h-11';
const TOUCH_SELECT = 'w-full data-[size=default]:h-11 lg:data-[size=default]:h-8';

function UploadDocumentForm({ onDone }: { onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState<DocumentType | ''>('');
  const [title, setTitle] = useState('');
  const upload = useUploadDocument();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file || !type) return;
    const form = new FormData();
    form.append('file', file);
    form.append('type', type);
    if (title.trim()) form.append('title', title.trim());
    upload.mutate(form, {
      onSuccess: () => {
        notifySuccess('Document uploaded and queued for extraction.');
        onDone();
      },
      onError: (error) => notifyError(serverMessage(error)),
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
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
        <Select value={type} onValueChange={(next) => setType(next as DocumentType)}>
          <SelectTrigger id="upload-type" className={TOUCH_SELECT}>
            <SelectValue placeholder="Choose a type" />
          </SelectTrigger>
          <SelectContent>
            {DOCUMENT_TYPES.map((documentType) => (
              <SelectItem key={documentType} value={documentType}>
                {DOCUMENT_TYPE_LABELS[documentType]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="upload-title">Title (optional)</Label>
        <Input
          id="upload-title"
          value={title}
          maxLength={200}
          className={TOUCH_INPUT}
          onChange={(event) => setTitle(event.target.value)}
        />
      </div>
      <Button type="submit" className="max-lg:h-11" disabled={!file || !type || upload.isPending}>
        Upload document
      </Button>
    </form>
  );
}

/** The "Upload document" button and the form it opens (a dialog, or a bottom sheet on a phone). */
export function UploadDocumentDialog({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={className} onClick={() => setOpen(true)}>
        <UploadIcon data-icon="inline-start" />
        Upload document
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Upload document"
        description="Choose a PDF and its type. It is queued for extraction right away."
      >
        <UploadDocumentForm onDone={() => setOpen(false)} />
      </ResponsiveDialog>
    </>
  );
}
