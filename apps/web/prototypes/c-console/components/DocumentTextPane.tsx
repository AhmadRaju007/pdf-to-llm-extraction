import { useEffect, useRef } from 'react';
import { splitHighlight } from '@/lib/highlight';
import { cn } from '@/lib/utils';
import { describeCharRange } from '../lib/value-text';

interface Props {
  text: string | null;
  start: number | null;
  end: number | null;
  /** The label of the value whose quote is highlighted. */
  selectedLabel: string | null;
  /** The pane scrolls itself (desktop); otherwise the page around it scrolls. */
  scrollsItself: boolean;
}

function lineCount(text: string): number {
  return text.split('\n').length;
}

function PaneHeader({ range, label }: { range: string | null; label: string | null }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border bg-sidebar px-3 py-1.5 text-xs">
      <span className="font-mono tracking-wide text-muted-foreground uppercase">Source text</span>
      <span className="min-w-0 truncate font-mono tabular-nums text-muted-foreground">
        {label ? <span className="font-sans">{label} </span> : null}
        <span className="text-foreground">{range ?? 'no highlight'}</span>
      </span>
    </div>
  );
}

/**
 * The parsed text in mono with a line-number gutter. The gutter is hidden from assistive technology and
 * cannot be selected, so copying the text gives the parsed text only; the <pre> holds exactly that text.
 */
export function DocumentTextPane({ text, start, end, selectedLabel, scrollsItself }: Props) {
  const markRef = useRef<HTMLElement>(null);
  const [before, mark, after] = splitHighlight(text ?? '', start, end);
  const range = mark ? describeCharRange(start, end) : null;

  useEffect(() => {
    markRef.current?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, [start, end, text]);

  if (text === null) {
    return <p className="p-4 text-sm text-muted-foreground">No parsed text for this version yet.</p>;
  }

  const lineNumbers = Array.from({ length: lineCount(text) }, (_, index) => index + 1);
  return (
    <div className={cn('flex flex-col bg-card', scrollsItself && 'h-full min-h-0')}>
      <PaneHeader range={range} label={selectedLabel} />
      <div className={cn('flex overflow-x-auto font-mono text-xs leading-5', scrollsItself && 'min-h-0 flex-1 overflow-y-auto')}>
        <div className="sticky left-0 z-10 shrink-0 border-r border-border bg-sidebar px-2 py-2 text-right text-muted-foreground tabular-nums select-none" aria-hidden="true">
          {lineNumbers.map((lineNumber) => (
            <span key={lineNumber} className="block">
              {lineNumber}
            </span>
          ))}
        </div>
        <pre aria-label="Parsed document text" className="shrink-0 px-3 py-2 whitespace-pre">
          {before}
          {mark ? (
            <mark ref={markRef} className="rounded-sm">
              {mark}
            </mark>
          ) : null}
          {after}
        </pre>
      </div>
    </div>
  );
}
