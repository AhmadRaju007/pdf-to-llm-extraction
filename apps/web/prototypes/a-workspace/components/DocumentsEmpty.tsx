import { UploadIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import type { DocumentFilter } from '../lib/document-filters';
import { TOUCH_BUTTON } from '../lib/touch';

const FILTERED_EMPTY: Record<Exclude<DocumentFilter, 'all'>, { title: string; description: string }> = {
  review: { title: 'Nothing needs review', description: 'Documents with values waiting for a decision show up here.' },
  active: { title: 'Nothing is in progress', description: 'Documents that are queued or being extracted show up here.' },
  failed: { title: 'No failed documents', description: 'Documents whose extraction failed show up here.' },
};

export function DocumentsEmpty({ filter, onUpload }: { filter: DocumentFilter; onUpload: () => void }) {
  if (filter === 'all') {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UploadIcon aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>No documents yet</EmptyTitle>
          <EmptyDescription>Upload a PDF to get started.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button className={TOUCH_BUTTON} onClick={onUpload}>
            <UploadIcon aria-hidden="true" /> Upload document
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  const text = FILTERED_EMPTY[filter];
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyTitle>{text.title}</EmptyTitle>
        <EmptyDescription>{text.description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild variant="outline" className={TOUCH_BUTTON}>
          <Link to="/">Show all documents</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}
