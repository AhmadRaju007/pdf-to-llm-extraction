import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { serverMessage } from '@/lib/errors';
import { useUploadVersion } from '@/lib/queries';

export function UploadVersion({ documentId, onUploaded }: { documentId: string; onUploaded: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const upload = useUploadVersion(documentId);

  function submit() {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    upload.mutate(form, {
      onSuccess: (r) => {
        toast.success(`Version ${r.version} uploaded and queued for extraction.`);
        setFile(null);
        if (inputRef.current) inputRef.current.value = '';
        onUploaded();
      },
      onError: (e) => toast.error(serverMessage(e)),
    });
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="grid gap-1.5">
        <Label htmlFor="new-version-file">New version (PDF)</Label>
        <Input
          id="new-version-file"
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </div>
      <Button onClick={submit} disabled={!file || upload.isPending}>
        Upload new version
      </Button>
    </div>
  );
}
