import { useState } from 'react';
import { FileUpIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { serverMessage } from '@/lib/errors';
import { useUploadVersion } from '@/lib/queries';
import { notifyError, notifySuccess } from '../lib/notify';
import { ResponsiveDialog } from './ResponsiveDialog';

interface FormProps {
  documentId: string;
  onUploaded: () => void;
  onDone: () => void;
}

function UploadVersionForm({ documentId, onUploaded, onDone }: FormProps) {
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
        onDone();
      },
      onError: (error) => notifyError(serverMessage(error)),
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="new-version-file">New version (PDF)</Label>
        <Input
          id="new-version-file"
          type="file"
          accept="application/pdf,.pdf"
          className="max-lg:h-11"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </div>
      <Button type="submit" className="max-lg:h-11" disabled={!file || upload.isPending}>
        Upload new version
      </Button>
    </form>
  );
}

interface Props {
  documentId: string;
  onUploaded: () => void;
}

/** The "Upload new version" button (current version only) and the form it opens. */
export function UploadVersionDialog({ documentId, onUploaded }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="max-lg:h-11" onClick={() => setOpen(true)}>
        <FileUpIcon data-icon="inline-start" />
        Upload new version
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Upload new version"
        description="The new PDF becomes the current version. Earlier versions stay readable."
      >
        <UploadVersionForm documentId={documentId} onUploaded={onUploaded} onDone={() => setOpen(false)} />
      </ResponsiveDialog>
    </>
  );
}
