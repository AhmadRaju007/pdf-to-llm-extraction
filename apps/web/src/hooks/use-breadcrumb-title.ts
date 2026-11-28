import { useEffect } from 'react';
import { useOutletContext } from 'react-router';
import type { LayoutContext } from '@/components/AppLayout';

/** Shows the given title in the top bar breadcrumb while the page is mounted. */
export function useBreadcrumbTitle(title: string | null) {
  const layout = useOutletContext<LayoutContext | null>();
  const setDocumentTitle = layout?.setDocumentTitle;
  useEffect(() => {
    if (!setDocumentTitle) return;
    setDocumentTitle(title);
    return () => setDocumentTitle(null);
  }, [title, setDocumentTitle]);
}
