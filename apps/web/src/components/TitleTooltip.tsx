import type { ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Shows the full text in a tooltip around content that may be cut off. */
export function TitleTooltip({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent className="max-w-sm text-pretty">{title}</TooltipContent>
    </Tooltip>
  );
}
