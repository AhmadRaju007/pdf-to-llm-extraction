import { useState } from 'react';
import { ArrowLeftIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { listHref, parseQueueView } from '../lib/queue-views';
import { stepValueId } from '../lib/value-order';
import { DetailAlerts } from './DetailAlerts';
import type { DetailViewProps } from './detail-view-props';
import { DocumentHeader } from './DocumentHeader';
import { DocumentTextPane } from './DocumentTextPane';
import { PhoneActionBar } from './PhoneActionBar';
import { PhoneValueCards } from './PhoneValueCards';
import { ReviewValueDialog } from './ReviewValueDialog';

type PhoneTab = 'values' | 'document';

/** Phone: one value at a time. Tap a value to see its quote; the sticky bar approves or corrects it. */
export function DetailPhone({ data, values, review, reviewMode, retrying, onSelectVersion, onShowCurrent, onRetry }: DetailViewProps) {
  const [tab, setTab] = useState<PhoneTab>('values');
  const [searchParams] = useSearchParams();
  const { selected } = review;
  const canReview = reviewMode === 'enabled';

  function openValue(id: string) {
    review.selectValue(id);
    setTab('document');
  }

  function showNextValue() {
    const nextId = stepValueId(values, selected?.id ?? null, 1);
    if (nextId) review.selectValue(nextId);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Link to={listHref(parseQueueView(searchParams.get('filter')))} className="flex min-h-11 items-center gap-2 px-4 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          Documents
        </Link>
        <DocumentHeader data={data} onSelectVersion={onSelectVersion} onUploaded={onShowCurrent} />
        <DetailAlerts data={data} retrying={retrying} onShowCurrent={onShowCurrent} onRetry={onRetry} />
        <Tabs value={tab} onValueChange={(next) => setTab(next as PhoneTab)} className="gap-2">
          <TabsList className="m-4 mb-1 h-14 w-[calc(100%-2rem)] p-1 group-data-horizontal/tabs:h-14">
            <TabsTrigger value="values" className="h-full">
              Values
            </TabsTrigger>
            <TabsTrigger value="document" className="h-full">
              Document
            </TabsTrigger>
          </TabsList>
          <TabsContent value="values">
            <PhoneValueCards values={values} selectedId={selected?.id ?? null} reviewMode={reviewMode} onOpen={openValue} />
          </TabsContent>
          <TabsContent value="document">
            <div className="grid gap-2 px-4 pb-4">
              <Button variant="outline" className="h-11 justify-start" onClick={() => setTab('values')}>
                <ArrowLeftIcon data-icon="inline-start" />
                Back to values
              </Button>
              <div className="overflow-hidden rounded-lg border border-border">
                <DocumentTextPane
                  text={data.version.parsedText}
                  start={selected?.evidenceStart ?? null}
                  end={selected?.evidenceEnd ?? null}
                  selectedLabel={selected?.label ?? null}
                  scrollsItself={false}
                />
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
      {canReview ? (
        <PhoneActionBar disabled={!selected || review.isApproving} onApprove={() => review.approveValue()} onCorrect={() => review.openCorrection()} onNext={showNextValue} />
      ) : null}
      <ReviewValueDialog documentId={data.id} value={review.correcting} onClose={review.closeCorrection} />
    </div>
  );
}
