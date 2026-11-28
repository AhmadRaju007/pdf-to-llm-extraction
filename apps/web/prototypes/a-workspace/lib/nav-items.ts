import { ClipboardCheckIcon, CircleAlertIcon, FilesIcon, LoaderCircleIcon, type LucideIcon } from 'lucide-react';
import type { DocumentFilter } from './document-filters';

export interface NavItem {
  filter: DocumentFilter;
  /** Full name, used in the sheet, headings and the accessible name. */
  label: string;
  /** Short name under the icon in the rail. */
  shortLabel: string;
  icon: LucideIcon;
  /** Alert counts are red; the in-progress count is neutral. */
  countTone: 'alert' | 'neutral';
  /** Page heading for this view. */
  heading: string;
}

const ITEMS_BY_FILTER: Record<DocumentFilter, NavItem> = {
  all: { filter: 'all', label: 'All documents', shortLabel: 'All', icon: FilesIcon, countTone: 'neutral', heading: 'Documents' },
  review: { filter: 'review', label: 'Needs review', shortLabel: 'Review', icon: ClipboardCheckIcon, countTone: 'alert', heading: 'Needs review' },
  active: { filter: 'active', label: 'In progress', shortLabel: 'Active', icon: LoaderCircleIcon, countTone: 'neutral', heading: 'In progress' },
  failed: { filter: 'failed', label: 'Failed', shortLabel: 'Failed', icon: CircleAlertIcon, countTone: 'alert', heading: 'Failed' },
};

export const NAV_ITEMS: readonly NavItem[] = [ITEMS_BY_FILTER.all, ITEMS_BY_FILTER.review, ITEMS_BY_FILTER.active, ITEMS_BY_FILTER.failed];

export function navItemFor(filter: DocumentFilter): NavItem {
  return ITEMS_BY_FILTER[filter];
}
