import { useEffect, useRef } from 'react';
import { ArrowLeftIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { splitHighlight } from '@/lib/highlight';
import { cn } from '@/lib/utils';
import { scrollIntoViewGently } from '@/lib/scroll';
import { TOUCH_BUTTON } from '@/lib/touch';
import { SCROLL_CONTENT_FIX, type PanelLayout } from '@/components/ValuesPanel';

interface Props {
  layout: PanelLayout;
  text: string | null;
  start: number | null;
  end: number | null;
  version: number;
  parser: string | null;
  /** Below lg: returns to the Values tab. */
  onBackToValues?: () => void;
}

function ParsedText({ text, start, end }: { text: string; start: number | null; end: number | null }) {
  const markRef = useRef<HTMLElement>(null);
  const [before, mark, after] = splitHighlight(text, start, end);

  useEffect(() => {
    scrollIntoViewGently(markRef.current, 'center');
  }, [start, end]);

  return (
    <pre aria-label="Parsed document text" className="p-4 text-sm leading-6 whitespace-pre-wrap wrap-anywhere">
      {before}
      {mark ? (
        <mark ref={markRef} className="rounded-sm bg-highlight px-0.5 text-highlight-foreground ring-2 ring-primary">
          {mark}
        </mark>
      ) : null}
      {after}
    </pre>
  );
}

export function DocumentTextPanel({ layout, text, start, end, version, parser, onBackToValues }: Props) {
  const body =
    text === null ? (
      <p className="p-4 text-sm text-muted-foreground">No parsed text for this version yet.</p>
    ) : (
      <ParsedText text={text} start={start} end={end} />
    );

  return (
    <Card className={cn('gap-0 py-0', layout === 'panel' && 'h-full')}>
      {onBackToValues ? (
        <div className="p-3">
          <Button variant="outline" className={TOUCH_BUTTON} onClick={onBackToValues}>
            <ArrowLeftIcon aria-hidden="true" /> Back to values
          </Button>
        </div>
      ) : null}
      <CardHeader className="flex shrink-0 flex-row items-center justify-between gap-2 border-b py-3">
        <CardTitle className="text-base">Document</CardTitle>
        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground tabular-nums">
          v{version}
          {parser ? ` . ${parser}` : ''}
        </span>
      </CardHeader>
      {layout === 'panel' ? <ScrollArea className={cn('min-h-0 flex-1', SCROLL_CONTENT_FIX)}>{body}</ScrollArea> : body}
    </Card>
  );
}
