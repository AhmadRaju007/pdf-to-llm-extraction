import { useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { splitHighlight } from '@/lib/highlight';

interface Props {
  text: string | null;
  start: number | null;
  end: number | null;
}

export function ParsedTextPanel({ text, start, end }: Props) {
  const markRef = useRef<HTMLElement>(null);
  const [before, mark, after] = splitHighlight(text ?? '', start, end);

  useEffect(() => {
    markRef.current?.scrollIntoView?.({ block: 'center' });
  }, [start, end]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Parsed text</CardTitle>
      </CardHeader>
      <CardContent>
        {text === null ? (
          <p className="text-sm text-muted-foreground">No parsed text for this version yet.</p>
        ) : (
          <pre
            aria-label="Parsed document text"
            className="max-h-[70vh] overflow-auto text-sm whitespace-pre-wrap break-words"
          >
            {before}
            {mark ? <mark ref={markRef} className="rounded-sm bg-highlight px-0.5 text-highlight-foreground">{mark}</mark> : null}
            {after}
          </pre>
        )}
      </CardContent>
    </Card>
  );
}
