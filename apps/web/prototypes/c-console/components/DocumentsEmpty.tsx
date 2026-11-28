import { FileTextIcon } from 'lucide-react';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { getQueueView, type QueueViewId } from '../lib/queue-views';
import { UploadDocumentDialog } from './UploadDocumentDialog';

/** Nothing in this view. The "All" view offers the upload; the others only say what is empty. */
export function DocumentsEmpty({ view }: { view: QueueViewId }) {
  const isEverything = view === 'all';
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileTextIcon />
        </EmptyMedia>
        <EmptyTitle>{getQueueView(view).emptyText}</EmptyTitle>
        <EmptyDescription>
          {isEverything ? 'Upload a PDF to get started.' : 'Documents show up here as soon as they match this view.'}
        </EmptyDescription>
      </EmptyHeader>
      {isEverything ? (
        <EmptyContent>
          <UploadDocumentDialog className="max-lg:h-11" />
        </EmptyContent>
      ) : null}
    </Empty>
  );
}
