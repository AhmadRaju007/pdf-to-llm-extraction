import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DocumentDetail, ValueView } from '@lomi/core';
import { serverMessage } from '@/lib/errors';
import { useRetry } from '@/lib/queries';
import { useMediaQuery, MEDIA_LG } from '../hooks/useMediaQuery';
import { useReviewActions } from '../hooks/useReviewActions';
import { useReviewShortcuts } from '../hooks/useReviewShortcuts';
import { useSceneActions } from '../hooks/useSceneActions';
import { notifyError, notifySuccess } from '../lib/notify';
import { needsReviewFirst, nextNeedsReview, readingOrder, stepFrom } from '../lib/notes';
import { scrollToValue } from '../lib/scroll';
import { DetailHeader } from './DetailHeader';
import { DetailNotices } from './DetailNotices';
import { QuoteSheet } from './QuoteSheet';
import { ReadingColumns } from './ReadingColumns';
import { useReadingLayout } from './ReadingLayout';
import { ReadingTabs, type ReadingTab } from './ReadingTabs';
import { ReviewDialog } from './ReviewDialog';
import type { ReviewMode } from './NoteActions';

interface DocumentViewProps {
  data: DocumentDetail;
  onSelectVersion: (version: string) => void;
  onShowCurrent: () => void;
}

function reviewModeFor(data: DocumentDetail): ReviewMode {
  if (!data.isCurrent) return 'hidden';
  return data.version.status === 'extracted' ? 'enabled' : 'disabled';
}

function findValue(values: readonly ValueView[], id: string | null): ValueView | null {
  return values.find((value) => value.id === id) ?? null;
}

/**
 * One loaded version of a document: header, notices, and either the page with margin notes (lg and up)
 * or the Document / Values tabs. Owns what is selected and which dialog is open. Mounted once per
 * version, so selection starts empty when the version changes.
 */
export function DocumentView({ data, onSelectVersion, onShowCurrent }: DocumentViewProps) {
  const { openShortcuts } = useReadingLayout();
  const isDesktop = useMediaQuery(MEDIA_LG);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reviewTargetId, setReviewTargetId] = useState<string | null>(null);
  const [sheetValueId, setSheetValueId] = useState<string | null>(null);
  const [tab, setTab] = useState<ReadingTab>('document');
  const [cameFromValues, setCameFromValues] = useState(false);
  const [scrollTargetId, setScrollTargetId] = useState<string | null>(null);
  const retry = useRetry(data.id);
  const { approve } = useReviewActions(data.id);

  const text = data.version.parsedText;
  const ordered = useMemo(() => readingOrder(data.values, text), [data.values, text]);
  const listValues = useMemo(() => needsReviewFirst(ordered), [ordered]);
  const reviewMode = reviewModeFor(data);
  const canReview = reviewMode === 'enabled';
  const hasContent = data.values.length > 0 || text !== null;

  useEffect(() => {
    if (!scrollTargetId || tab !== 'document') return;
    const frame = requestAnimationFrame(() => {
      scrollToValue(scrollTargetId);
      setScrollTargetId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollTargetId, tab]);

  const focusValue = useCallback((valueId: string) => {
    setSelectedId(valueId);
    setScrollTargetId(valueId);
  }, []);

  const toggleSelected = useCallback((valueId: string) => {
    setSelectedId((current) => (current === valueId ? null : valueId));
  }, []);

  const openReview = useCallback((value: ValueView) => {
    setSelectedId(value.id);
    setSheetValueId(null);
    setReviewTargetId(value.id);
  }, []);

  const approveValue = useCallback(
    (value: ValueView) => {
      approve(value, {
        onSaved: () => {
          setSheetValueId(null);
          const next = nextNeedsReview(ordered, value.id);
          if (!next) return;
          // On the Values tab there is no text to scroll, so only mark the next value.
          if (tab === 'document') focusValue(next.id);
          else setSelectedId(next.id);
        },
      });
    },
    [approve, ordered, focusValue, tab],
  );

  const approveForScene = useCallback(
    (value: ValueView) => {
      // Below lg the result of an approval is visible in the Values list.
      if (!isDesktop) setTab('values');
      approveValue(value);
    },
    [isDesktop, approveValue],
  );

  function openInDocument(valueId: string) {
    setSelectedId(valueId);
    setTab('document');
    setCameFromValues(true);
    setScrollTargetId(valueId);
  }

  function clickQuote(valueId: string) {
    setSelectedId(valueId);
    if (!isDesktop) setSheetValueId(valueId);
  }

  function stepSelection(offset: 1 | -1) {
    const next = stepFrom(ordered, selectedId, offset);
    if (next) focusValue(next.id);
  }

  function retryExtraction() {
    retry.mutate(undefined, {
      onSuccess: () => notifySuccess('Extraction queued again.'),
      onError: (error) => notifyError(serverMessage(error)),
    });
  }

  const selectedValue = findValue(data.values, selectedId);
  useReviewShortcuts(
    {
      next: () => stepSelection(1),
      previous: () => stepSelection(-1),
      approve: () => selectedValue && approveValue(selectedValue),
      correct: () => selectedValue && openReview(selectedValue),
      help: openShortcuts,
    },
    canReview,
  );
  useSceneActions({
    values: data.values,
    enabled: canReview,
    onSelect: setSelectedId,
    onOpenReview: openReview,
    onApprove: approveForScene,
  });

  return (
    <div className="grid max-w-292 gap-6">
      <DetailHeader data={data} onSelectVersion={onSelectVersion} onUploaded={onShowCurrent} />
      <DetailNotices data={data} onShowCurrent={onShowCurrent} onRetry={retryExtraction} isRetrying={retry.isPending} />
      {hasContent && isDesktop ? (
        <ReadingColumns
          text={text}
          versionLabel={`v${data.version.version}`}
          values={ordered}
          selectedId={selectedId}
          reviewMode={reviewMode}
          showShortcutHint={canReview}
          onSelect={toggleSelected}
          onQuoteClick={clickQuote}
          onApprove={approveValue}
          onCorrect={openReview}
        />
      ) : null}
      {hasContent && !isDesktop ? (
        <ReadingTabs
          tab={tab}
          onTabChange={setTab}
          text={text}
          versionLabel={`v${data.version.version}`}
          values={ordered}
          listValues={listValues}
          selectedId={selectedId}
          reviewMode={reviewMode}
          showShortcutHint={canReview}
          cameFromValues={cameFromValues}
          onOpenInDocument={openInDocument}
          onQuoteClick={clickQuote}
          onBackToValues={() => {
            setTab('values');
            setCameFromValues(false);
          }}
          onApprove={approveValue}
          onCorrect={openReview}
        />
      ) : null}
      <ReviewDialog
        documentId={data.id}
        value={findValue(data.values, reviewTargetId)}
        onClose={() => setReviewTargetId(null)}
      />
      {isDesktop ? null : (
        <QuoteSheet
          value={findValue(data.values, sheetValueId)}
          reviewMode={reviewMode}
          onClose={() => setSheetValueId(null)}
          onApprove={approveValue}
          onCorrect={openReview}
        />
      )}
    </div>
  );
}
