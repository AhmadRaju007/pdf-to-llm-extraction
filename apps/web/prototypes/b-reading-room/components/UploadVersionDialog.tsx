import { useState } from 'react';
import { UploadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { serverMessage } from '@/lib/errors';
import { useUploadVersion } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { notifyError, notifySuccess } from '../lib/notify';
import { TOUCH_BUTTON, TOUCH_INPUT } from '../lib/touch';
import { ResponsiveDialog } from './ResponsiveDialog';

interface UploadVersionFormProps {
  documentId: string;
  onUploaded: () => void;
}

function UploadVersionForm({ documentId, onUploaded }: UploadVersionFormProps) {
  const [file, setFile] = useState<File | null>(null);
  const upload = useUploadVersion(documentId);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    upload.mutate(form, {
      onSuccess: (accepted) => {
        notifySuccess(`Version ${accepted.version} uploaded and queued for extraction.`);
        onUploaded();
      },
      onError: (error) => notifyError(serverMessage(error)),
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="new-version-file">New version (PDF)</Label>
        <Input
          id="new-version-file"
          type="file"
          accept="application/pdf,.pdf"
          className={cn(TOUCH_INPUT, 'pt-2.5 lg:pt-1.5')}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </div>
      <Button type="submit" className={TOUCH_BUTTON} disabled={!file || upload.isPending}>
        Upload new version
      </Button>
    </form>
  );
}

/** "Upload new version" for the current version of a document. */
export function UploadVersionDialog({ documentId, onUploaded }: { documentId: string; onUploaded: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className={TOUCH_BUTTON} onClick={() => setOpen(true)}>
        <UploadIcon data-icon="inline-start" />
        Upload new version
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Upload a new version"
        description="The new version replaces the current one once it is extracted. Reviews that still apply are carried over."
      >
        <UploadVersionForm
          documentId={documentId}
          onUploaded={() => {
            setOpen(false);
            onUploaded();
          }}
        />
      </ResponsiveDialog>
    </>
  );
}
