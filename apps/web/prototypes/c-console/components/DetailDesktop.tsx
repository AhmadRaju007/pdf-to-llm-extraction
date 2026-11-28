import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { DetailAlerts } from './DetailAlerts';
import type { DetailViewProps } from './detail-view-props';
import { DocumentHeader } from './DocumentHeader';
import { DocumentTextPane } from './DocumentTextPane';
import { ReviewValueDialog } from './ReviewValueDialog';
import { ValueList } from './ValueList';

/** Desktop: header, alerts, then values and source text side by side (the queue is the pane on the left). */
export function DetailDesktop({ data, values, review, reviewMode, retrying, onSelectVersion, onShowCurrent, onRetry }: DetailViewProps) {
  const { selected } = review;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <DocumentHeader data={data} onSelectVersion={onSelectVersion} onUploaded={onShowCurrent} />
      <DetailAlerts data={data} retrying={retrying} onShowCurrent={onShowCurrent} onRetry={onRetry} />
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel defaultSize="50%" minSize="30%">
          <div className="h-full overflow-y-auto">
            <ValueList
              values={values}
              selectedId={selected?.id ?? null}
              reviewMode={reviewMode}
              approving={review.isApproving}
              onSelect={review.selectValue}
              onApprove={review.approveValue}
              onCorrect={review.openCorrection}
            />
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="50%" minSize="25%">
          <DocumentTextPane
            text={data.version.parsedText}
            start={selected?.evidenceStart ?? null}
            end={selected?.evidenceEnd ?? null}
            selectedLabel={selected?.label ?? null}
            scrollsItself
          />
        </ResizablePanel>
      </ResizablePanelGroup>
      <ReviewValueDialog documentId={data.id} value={review.correcting} onClose={review.closeCorrection} />
    </div>
  );
}
