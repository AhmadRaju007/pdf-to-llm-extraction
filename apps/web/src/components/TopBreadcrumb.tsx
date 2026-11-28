import { Link } from 'react-router';
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { TitleTooltip } from '@/components/TitleTooltip';

const CRUMB_HEIGHT = 'inline-flex h-11 items-center lg:h-8';

export function TopBreadcrumb({ documentTitle, isDocumentPage }: { documentTitle: string | null; isDocumentPage: boolean }) {
  const title = documentTitle ?? 'Document';
  return (
    <Breadcrumb>
      <BreadcrumbList className="flex-nowrap text-sidebar-foreground/80">
        <BreadcrumbItem>
          {isDocumentPage ? (
            <BreadcrumbLink asChild className={`${CRUMB_HEIGHT} hover:text-sidebar-foreground`}>
              <Link to="/">Documents</Link>
            </BreadcrumbLink>
          ) : (
            <BreadcrumbPage className={`${CRUMB_HEIGHT} text-sidebar-foreground`}>Documents</BreadcrumbPage>
          )}
        </BreadcrumbItem>
        {isDocumentPage ? (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem className="min-w-0">
              <TitleTooltip title={title}>
                <BreadcrumbPage tabIndex={0} className={`${CRUMB_HEIGHT} min-w-0 text-sidebar-foreground`}>
                  <span className="truncate">{title}</span>
                </BreadcrumbPage>
              </TitleTooltip>
            </BreadcrumbItem>
          </>
        ) : null}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
