import type { ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface Props {
  text: string;
  className?: string;
  children?: ReactNode;
}

/** One line of text that truncates, with the full text in a tooltip. */
export function TruncatedText({ text, className, children }: Props) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn('block min-w-0 truncate', className)}>{children ?? text}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-sm break-words">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}
