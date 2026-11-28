import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DetailAlerts } from './DetailAlerts';
import type { DetailViewProps } from './detail-view-props';
import { DocumentHeader } from './DocumentHeader';
import { DocumentTextPane } from './DocumentTextPane';
import { QueueSheetButton } from './QueueSheetButton';
import { ReviewValueDialog } from './ReviewValueDialog';
import { ValueList } from './ValueList';

/** Tablet: no queue pane (a Queue button opens it), values and document in tabs. */
export function DetailTablet({ data, values, review, reviewMode, retrying, onSelectVersion, onShowCurrent, onRetry }: DetailViewProps) {
  const { selected } = review;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <DocumentHeader data={data} leading={<QueueSheetButton />} onSelectVersion={onSelectVersion} onUploaded={onShowCurrent} />
      <DetailAlerts data={data} retrying={retrying} onShowCurrent={onShowCurrent} onRetry={onRetry} />
      <Tabs defaultValue="values" className="min-h-0 flex-1 gap-0">
        <TabsList className="m-4 h-14 w-64 p-1 group-data-horizontal/tabs:h-14">
          <TabsTrigger value="values" className="h-full">
            Values
          </TabsTrigger>
          <TabsTrigger value="document" className="h-full">
            Document
          </TabsTrigger>
        </TabsList>
        <TabsContent value="values" className="min-h-0 overflow-y-auto">
          <ValueList
            values={values}
            selectedId={selected?.id ?? null}
            reviewMode={reviewMode}
            approving={review.isApproving}
            onSelect={review.selectValue}
            onApprove={review.approveValue}
            onCorrect={review.openCorrection}
          />
        </TabsContent>
        <TabsContent value="document" className="min-h-0 overflow-y-auto">
          <DocumentTextPane
            text={data.version.parsedText}
            start={selected?.evidenceStart ?? null}
            end={selected?.evidenceEnd ?? null}
            selectedLabel={selected?.label ?? null}
            scrollsItself={false}
          />
        </TabsContent>
      </Tabs>
      <ReviewValueDialog documentId={data.id} value={review.correcting} onClose={review.closeCorrection} />
    </div>
  );
}
