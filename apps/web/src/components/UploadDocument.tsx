import { useState } from 'react';
import { DOCUMENT_TYPES } from '@lomi/core';
import type { DocumentType } from '@lomi/core';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { serverMessage } from '@/lib/errors';
import { DOCUMENT_TYPE_LABELS } from '@/lib/labels';
import { useUploadDocument } from '@/lib/queries';

export function UploadDocument() {
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState<DocumentType | ''>('');
  const [title, setTitle] = useState('');
  const [inputKey, setInputKey] = useState(0);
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
        toast.success('Document uploaded and queued for extraction.');
        setFile(null);
        setTitle('');
        setInputKey((k) => k + 1);
      },
      onError: (e) => toast.error(serverMessage(e)),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload document</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="upload-file">PDF file</Label>
            <Input
              key={inputKey}
              id="upload-file"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="upload-type">Document type</Label>
            <Select value={type} onValueChange={(v) => setType(v as DocumentType)}>
              <SelectTrigger id="upload-type" className="w-44">
                <SelectValue placeholder="Choose a type" />
              </SelectTrigger>
              <SelectContent>
                {DOCUMENT_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {DOCUMENT_TYPE_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="upload-title">Title (optional)</Label>
            <Input id="upload-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
          </div>
          <Button type="submit" disabled={!file || !type || upload.isPending}>
            Upload document
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
