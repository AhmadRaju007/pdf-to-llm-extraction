import { useMemo, useRef, useState } from 'react';
import type { DocumentDetail, ValueView } from '@lomi/core';
import { useSearchParams } from 'react-router';
import { BulkApproveDialog } from '@/components/BulkApproveDialog';
import { DetailAlerts } from '@/components/DetailAlerts';
import { DetailHeader } from '@/components/DetailHeader';
import { DocumentTextPanel } from '@/components/DocumentTextPanel';
import { ReviewValueDialog } from '@/components/ReviewValueDialog';
import { UploadVersionDialog } from '@/components/UploadVersionDialog';
import { ValuesPanel } from '@/components/ValuesPanel';
import type { ReviewMode } from '@/components/ValueRow';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApproveValue } from '@/hooks/use-approve-value';
import { useBreadcrumbTitle } from '@/hooks/use-breadcrumb-title';
import { useIsLg } from '@/hooks/use-media-query';
import { useReviewShortcuts } from '@/hooks/use-review-shortcuts';
import { setShortcutsDialogOpen } from '@/hooks/use-shortcuts-dialog';
import { useValueSelection } from '@/hooks/use-value-selection';
import { serverMessage } from '@/lib/errors';
import { notifyError, notifySuccess } from '@/lib/notify';
import { orderValues } from '@/lib/order-values';
import { useRetry } from '@/lib/queries';

type DetailTab = 'values' | 'document';

// Radix makes a tab panel focusable; the ui primitive hides its outline, so the ring is added here.
const TAB_PANEL_FOCUS = 'focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring';

function bulkReturnFocusTarget(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-bulk-approve-trigger]');
}

function reviewModeFor(data: DocumentDetail): ReviewMode {
  if (!data.isCurrent) return 'hidden';
  return data.version.status === 'extracted' ? 'enabled' : 'disabled';
}

export function DocumentWorkspace({ data }: { data: DocumentDetail }) {
  const documentId = data.id;
  const isLg = useIsLg();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<DetailTab>('values');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [reviewValueId, setReviewValueId] = useState<string | null>(null);
  const reviewOpenerRef = useRef<HTMLElement | null>(null);
  const retry = useRetry(documentId);
  const { approve, isApproving } = useApproveValue(documentId);
  const values = useMemo(() => orderValues(data.values), [data.values]);
  const selection = useValueSelection(values);
  useBreadcrumbTitle(data.title);

  const { version } = data;
  const reviewMode = reviewModeFor(data);
  const canReview = reviewMode === 'enabled';
  const pendingValues = useMemo(() => values.filter((value) => value.state === 'pending'), [values]);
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
    const opener = document.activeElement;
    reviewOpenerRef.current = opener instanceof HTMLElement && opener !== document.body ? opener : null;
    setReviewValueId(value.id);
    setReviewOpen(true);
  }

  // Below lg the panels are tabs: choosing a value shows its quote in the document straight away.
  function selectValue(valueId: string) {
    selection.select(valueId);
    if (!isLg) setTab('document');
  }

  // Closing the dialog returns focus to what opened it, or to the value's row when a shortcut opened it.
  function reviewReturnFocusTarget(): HTMLElement | null {
    const opener = reviewOpenerRef.current;
    if (opener?.isConnected) return opener;
    return document.querySelector<HTMLElement>(`[data-value-id="${reviewValueId}"]`);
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

  function openBulkApprove() {
    if (pendingValues.length > 0) setBulkOpen(true);
  }

  // The list is still the pre-approval one here, so values approved in the run are skipped by id.
  function selectNextPendingAfterBulk(approved: readonly ValueView[]) {
    const approvedIds = new Set(approved.map((value) => value.id));
    const nextPending = pendingValues.find((value) => !approvedIds.has(value.id));
    if (nextPending) selection.select(nextPending.id);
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
    onApproveAll: openBulkApprove,
    onCorrect: correctSelected,
    onShowShortcuts: () => setShortcutsDialogOpen(true),
  });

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
      onApproveAll={openBulkApprove}
    />
  );
  const documentPanel = (
    <DocumentTextPanel
      layout={isLg ? 'panel' : 'flow'}
      text={version.parsedText}
      start={selection.selected?.evidenceStart ?? null}
      end={selection.selected?.evidenceEnd ?? null}
      version={version.version}
      onBackToValues={isLg ? undefined : () => setTab('values')}
    />
  );

  const desktopLayout = (
    <div className="flex h-full flex-col gap-3">
      <div className="grid max-h-3/5 shrink-0 gap-3 overflow-y-auto">{header}</div>
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1">
        <ResizablePanel defaultSize="45%" minSize="30%" className="min-w-0 p-px">
          {valuesPanel}
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize="55%" minSize="30%" className="min-w-0 p-px">
          {documentPanel}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );

  const tabbedLayout = (
    <div className="grid gap-4 sm:gap-6">
      {header}
      <Tabs value={tab} onValueChange={(next) => setTab(next as DetailTab)} className="gap-2">
        <div className="sticky top-0 z-10 -mx-4 bg-background px-4 py-2 before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-background sm:-mx-6 sm:px-6 sm:before:h-6">
          <TabsList className="w-full group-data-horizontal/tabs:h-13">
            <TabsTrigger value="values">Values</TabsTrigger>
            <TabsTrigger value="document">Document</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="values" className={TAB_PANEL_FOCUS}>
          {valuesPanel}
        </TabsContent>
        <TabsContent value="document" className={TAB_PANEL_FOCUS}>
          {documentPanel}
        </TabsContent>
      </Tabs>
    </div>
  );

  return (
    <>
      {isLg ? desktopLayout : tabbedLayout}
      <UploadVersionDialog
        documentId={documentId}
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={() => {
          setUploadOpen(false);
          changeVersionParam(null);
        }}
      />
      <BulkApproveDialog
        documentId={documentId}
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        values={pendingValues}
        onApproved={selectNextPendingAfterBulk}
        returnFocusTarget={bulkReturnFocusTarget}
      />
      {reviewValue ? <ReviewValueDialog documentId={documentId} open={reviewOpen} onOpenChange={setReviewOpen} value={reviewValue} returnFocusTarget={reviewReturnFocusTarget} /> : null}
    </>
  );
}
