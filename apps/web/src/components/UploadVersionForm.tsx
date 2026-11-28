import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { serverMessage } from '@/lib/errors';
import { useUploadVersion } from '@/lib/queries';
import { notifyError, notifyInfo, notifySuccess } from '@/lib/notify';
import { TOUCH_BUTTON, TOUCH_INPUT } from '@/lib/touch';
import { ResponsiveDialogFooter } from '@/components/ResponsiveDialog';

const FORM_ID = 'upload-version-form';

function identicalFileMessage(accepted: { version: number; status: string }): string {
  const message = `This file is identical to version ${accepted.version}. Nothing was uploaded.`;
  if (accepted.status !== 'failed') return message;
  return `${message} Use Retry extraction to try it again.`;
}

interface Props {
  documentId: string;
  onUploaded: () => void;
}

/** Uploads a new version of one document (same behaviour as the current app), inside a ResponsiveDialog. */
export function UploadVersionForm({ documentId, onUploaded }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const upload = useUploadVersion(documentId);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    upload.mutate(form, {
      onSuccess: (accepted) => {
        if (accepted.created) {
          notifySuccess(`Version ${accepted.version} uploaded and queued for extraction.`);
        } else {
          notifyInfo(identicalFileMessage(accepted));
        }
        onUploaded();
      },
      onError: (error) => notifyError(serverMessage(error)),
    });
  }

  return (
    <>
      <form id={FORM_ID} onSubmit={submit} className="grid gap-1.5">
        <Label htmlFor="new-version-file">New version (PDF)</Label>
        <Input
          id="new-version-file"
          type="file"
          accept="application/pdf,.pdf"
          className={TOUCH_INPUT}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </form>
      <ResponsiveDialogFooter>
        <Button type="submit" form={FORM_ID} className={TOUCH_BUTTON} disabled={!file || upload.isPending}>
          Upload new version
        </Button>
      </ResponsiveDialogFooter>
    </>
  );
}
