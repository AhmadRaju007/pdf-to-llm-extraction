import { useEffect, useMemo, useState } from 'react';
import type { DocumentDetail, ValueView } from '@lomi/core';
import { useOutletContext, useSearchParams } from 'react-router';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { serverMessage } from '@/lib/errors';
import { useRetry } from '@/lib/queries';
import { useApproveValue } from '../hooks/use-approve-value';
import { useIsLg } from '../hooks/use-media-query';
import { useReviewShortcuts } from '../hooks/use-review-shortcuts';
import { useScenePlayback } from '../hooks/use-scene-playback';
import { useValueSelection } from '../hooks/use-value-selection';
import { notifyError, notifySuccess } from '../lib/notify';
import { orderValues } from '../lib/order-values';
import type { ShellContext } from './AppShell';
import { DetailAlerts } from './DetailAlerts';
import { DetailHeader } from './DetailHeader';
import { DocumentTextPanel } from './DocumentTextPanel';
import { ReviewValueDialog } from './ReviewValueDialog';
import { ResponsiveDialog } from './ResponsiveDialog';
import { UploadVersionForm } from './UploadVersionForm';
import { ValuesPanel } from './ValuesPanel';
import type { ReviewMode } from './ValueRow';

type DetailTab = 'values' | 'document';

function reviewModeFor(data: DocumentDetail): ReviewMode {
  if (!data.isCurrent) return 'hidden';
  return data.version.status === 'extracted' ? 'enabled' : 'disabled';
}

/** Shares the document title with the top bar's breadcrumb while this page is open. */
function useBreadcrumbTitle(title: string): void {
  const { setDocumentTitle } = useOutletContext<ShellContext>();
  useEffect(() => {
    setDocumentTitle(title);
    return () => setDocumentTitle(null);
  }, [title, setDocumentTitle]);
}

export function DocumentWorkspace({ data }: { data: DocumentDetail }) {
  const documentId = data.id;
  const isLg = useIsLg();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<DetailTab>('values');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewValueId, setReviewValueId] = useState<string | null>(null);
  const retry = useRetry(documentId);
  const { approve, isApproving } = useApproveValue(documentId);
  const values = useMemo(() => orderValues(data.values), [data.values]);
  const selection = useValueSelection(values);
  useBreadcrumbTitle(data.title);

  const { version } = data;
  const reviewMode = reviewModeFor(data);
  const canReview = reviewMode === 'enabled';
  const reviewValue = values.find((value) => value.id === reviewValueId) ?? null;

  function changeVersionParam(next: string | null) {
    const params = new URLSearchParams(searchParams);
    if (next === null) params.delete('version');
    else params.set('version', next);
    setSearchParams(params);
    selection.clear();
  }

  function selectVersion(value: string) {
    changeVersionParam(Number(value) === data.currentVersion ? null : value);
  }

  function openReview(value: ValueView) {
    setReviewValueId(value.id);
    setReviewOpen(true);
  }

  // Below lg the panels are tabs: choosing a value shows its quote in the document straight away.
  function selectValue(valueId: string) {
    selection.select(valueId);
    if (!isLg) setTab('document');
  }

  function retryExtraction() {
    retry.mutate(undefined, {
      onSuccess: () => notifySuccess('Extraction queued again.'),
      onError: (error) => notifyError(serverMessage(error)),
    });
  }

  function approveSelected() {
    const { selected } = selection;
    if (!selected) return;
    approve(selected, () => selection.selectNextPending(selected.id));
  }

  function correctSelected() {
    if (selection.selected) openReview(selection.selected);
  }

  const valuesVisible = isLg || tab === 'values';
  useReviewShortcuts({
    enabled: canReview && valuesVisible,
    onNext: selection.selectNext,
    onPrevious: selection.selectPrevious,
    onApprove: approveSelected,
    onCorrect: correctSelected,
  });
  useScenePlayback({ ready: canReview, values, select: selection.select, openReview, approve });

  const header = (
    <>
      <DetailHeader data={data} onSelectVersion={selectVersion} onUploadVersion={() => setUploadOpen(true)} />
      <DetailAlerts data={data} isRetrying={retry.isPending} onShowCurrent={() => changeVersionParam(null)} onRetry={retryExtraction} />
    </>
  );

  const valuesPanel = (
    <ValuesPanel
      layout={isLg ? 'panel' : 'flow'}
      values={values}
      selectedId={selection.selectedId}
      reviewMode={reviewMode}
      isApproving={isApproving}
      showShortcutHint={canReview}
      onSelect={selectValue}
      onApprove={approve}
      onCorrect={openReview}
    />
  );
  const documentPanel = (
    <DocumentTextPanel
      layout={isLg ? 'panel' : 'flow'}
      text={version.parsedText}
      start={selection.selected?.evidenceStart ?? null}
      end={selection.selected?.evidenceEnd ?? null}
      version={version.version}
      parser={version.parser}
      onBackToValues={isLg ? undefined : () => setTab('values')}
    />
  );

  return (
    <>
      {isLg ? (
        <div className="flex h-full flex-col">
          <div className="grid max-h-3/5 shrink-0 gap-3 overflow-y-auto px-6 pt-4 pb-3">{header}</div>
          <div className="relative min-h-0 flex-1">
            <div className="absolute inset-0 px-6 pb-4">
              <ResizablePanelGroup orientation="horizontal">
                <ResizablePanel defaultSize="45%" minSize="30%" className="min-w-0">
                  {valuesPanel}
                </ResizablePanel>
                <ResizableHandle withHandle className="mx-2" />
                <ResizablePanel defaultSize="55%" minSize="30%" className="min-w-0">
                  {documentPanel}
                </ResizablePanel>
              </ResizablePanelGroup>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-3 p-4 sm:p-6">
          {header}
          <Tabs value={tab} onValueChange={(next) => setTab(next as DetailTab)}>
            <div className="sticky top-0 z-10 -mx-4 border-b bg-background px-4 py-2 sm:-mx-6 sm:px-6">
              <TabsList className="w-full group-data-horizontal/tabs:h-13">
                <TabsTrigger value="values">Values</TabsTrigger>
                <TabsTrigger value="document">Document</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="values">{valuesPanel}</TabsContent>
            <TabsContent value="document">{documentPanel}</TabsContent>
          </Tabs>
        </div>
      )}

      <ResponsiveDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        title="Upload new version"
        description="Choose the PDF for the next version. It is extracted again and your earlier reviews carry over where the value is unchanged."
      >
        <UploadVersionForm
          documentId={documentId}
          onUploaded={() => {
            setUploadOpen(false);
            changeVersionParam(null);
          }}
        />
      </ResponsiveDialog>
      {reviewValue ? <ReviewValueDialog documentId={documentId} open={reviewOpen} onOpenChange={setReviewOpen} value={reviewValue} /> : null}
    </>
  );
}
