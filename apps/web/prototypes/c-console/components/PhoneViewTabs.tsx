import type { ReactNode } from 'react';
import type { DocumentListItem } from '@lomi/core';
import { useSearchParams } from 'react-router';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { countByView, QUEUE_VIEWS, type QueueViewId } from '../lib/queue-views';

function isAlarming(id: QueueViewId): boolean {
  return id === 'review' || id === 'failed';
}

interface Props {
  documents: readonly DocumentListItem[];
  view: QueueViewId;
  children: ReactNode;
}

/** Phone: a segmented control for the four queue views, with counts. */
export function PhoneViewTabs({ documents, view, children }: Props) {
  const [, setSearchParams] = useSearchParams();
  const counts = countByView(documents);

  function selectView(next: string) {
    const target = QUEUE_VIEWS.find((candidate) => candidate.id === next);
    const filter = target?.filterParam ?? null;
    setSearchParams(filter ? { filter } : {}, { replace: true });
  }

  return (
    <Tabs value={view} onValueChange={selectView} className="gap-3">
      <TabsList className="h-14 w-full p-1 group-data-horizontal/tabs:h-14">
        {QUEUE_VIEWS.map((queueView) => (
          <TabsTrigger key={queueView.id} value={queueView.id} className="h-full flex-col gap-0 px-1 text-xs">
            <span>{queueView.shortLabel}</span>
            <span className={cn('font-mono tabular-nums', isAlarming(queueView.id) && counts[queueView.id] > 0 && 'text-destructive')}>
              {counts[queueView.id]}
            </span>
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={view}>{children}</TabsContent>
    </Tabs>
  );
}
