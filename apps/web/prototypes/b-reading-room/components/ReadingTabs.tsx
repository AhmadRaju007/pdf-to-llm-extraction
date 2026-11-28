import { ArrowLeftIcon } from 'lucide-react';
import type { ValueView } from '@lomi/core';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DocumentSheet } from './DocumentSheet';
import type { ReviewMode } from './NoteActions';
import { ShortcutHint } from './ShortcutHint';
import { ValuesList } from './ValuesList';

export type ReadingTab = 'document' | 'values';

interface ReadingTabsProps {
  tab: ReadingTab;
  onTabChange: (tab: ReadingTab) => void;
  text: string | null;
  /** For the running head of the page, for example "v2". */
  versionLabel: string;
  /** Values in reading order, for the quotes in the text. */
  values: readonly ValueView[];
  /** Values for the list: needs review first. */
  listValues: readonly ValueView[];
  selectedId: string | null;
  reviewMode: ReviewMode;
  showShortcutHint: boolean;
  /** True after a value was opened from the list, which adds the "Back to values" button. */
  cameFromValues: boolean;
  onOpenInDocument: (valueId: string) => void;
  onQuoteClick: (valueId: string) => void;
  onBackToValues: () => void;
  onApprove: (value: ValueView) => void;
  onCorrect: (value: ValueView) => void;
}

const TAB_TRIGGER_CLASS =
  'h-full rounded-none text-base after:bottom-0 data-active:text-primary group-data-[variant=line]/tabs-list:data-active:after:bg-primary';

function needsReviewCount(values: readonly ValueView[]): number {
  return values.filter((value) => value.state === 'pending').length;
}

/** Below lg: two tabs, Document first because the document is the hero. The tab bar sticks under the top bar. */
export function ReadingTabs(props: ReadingTabsProps) {
  const { tab, onTabChange, text, values, listValues, selectedId, reviewMode, showShortcutHint, cameFromValues } = props;
  const pendingCount = needsReviewCount(values);
  return (
    <Tabs value={tab} onValueChange={(next) => onTabChange(next as ReadingTab)} className="gap-4">
      <TabsList
        variant="line"
        className="sticky top-14 z-20 w-full rounded-none border-b bg-background p-0 group-data-horizontal/tabs:h-12"
      >
        <TabsTrigger value="document" className={TAB_TRIGGER_CLASS}>
          Document
        </TabsTrigger>
        <TabsTrigger value="values" className={TAB_TRIGGER_CLASS}>
          Values
          {pendingCount > 0 ? <span className="tabular-nums text-destructive">{pendingCount}</span> : null}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="document" className="grid gap-3">
        <DocumentSheet text={text} values={values} selectedId={selectedId} onQuoteClick={props.onQuoteClick}
          versionLabel={props.versionLabel}
        />
        {showShortcutHint ? <ShortcutHint /> : null}
        {cameFromValues ? (
          <div className="pointer-events-none sticky bottom-4 flex justify-center">
            <Button
              variant="outline"
              className="pointer-events-auto h-11 rounded-full bg-card px-4 shadow-sm"
              onClick={props.onBackToValues}
            >
              <ArrowLeftIcon data-icon="inline-start" />
              Back to values
            </Button>
          </div>
        ) : null}
      </TabsContent>
      <TabsContent value="values">
        <ValuesList
          values={listValues}
          text={text}
          selectedId={selectedId}
          reviewMode={reviewMode}
          onOpenInDocument={props.onOpenInDocument}
          onApprove={props.onApprove}
          onCorrect={props.onCorrect}
        />
      </TabsContent>
    </Tabs>
  );
}
