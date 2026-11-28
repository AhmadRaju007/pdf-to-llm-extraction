import { useRef } from 'react';
import type { ValueView } from '@lomi/core';
import { DocumentSheet } from './DocumentSheet';
import { NotesColumn } from './NotesColumn';
import type { ReviewMode } from './NoteActions';
import { ShortcutHint } from './ShortcutHint';

interface ReadingColumnsProps {
  text: string | null;
  /** For the running head of the page, for example "v2". */
  versionLabel: string;
  /** Values in reading order. */
  values: readonly ValueView[];
  selectedId: string | null;
  reviewMode: ReviewMode;
  showShortcutHint: boolean;
  onSelect: (valueId: string) => void;
  onQuoteClick: (valueId: string) => void;
  onApprove: (value: ValueView) => void;
  onCorrect: (value: ValueView) => void;
}

/** Desktop: the page on the left at a reading measure, the margin notes beside it. */
export function ReadingColumns({
  text,
  versionLabel,
  values,
  selectedId,
  reviewMode,
  showShortcutHint,
  onSelect,
  onQuoteClick,
  onApprove,
  onCorrect,
}: ReadingColumnsProps) {
  const textRef = useRef<HTMLPreElement>(null);
  return (
    <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,48rem)_22rem]">
      <div className="grid gap-3">
        <DocumentSheet text={text} values={values} selectedId={selectedId} onQuoteClick={onQuoteClick} textRef={textRef}
          versionLabel={versionLabel}
        />
        {showShortcutHint ? <ShortcutHint /> : null}
      </div>
      <NotesColumn
        values={values}
        text={text}
        selectedId={selectedId}
        reviewMode={reviewMode}
        sheetRef={textRef}
        onSelect={onSelect}
        onApprove={onApprove}
        onCorrect={onCorrect}
      />
    </div>
  );
}
