import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { TOUCH_BUTTON } from '@/lib/touch';

export function NotFoundPage() {
  return (
    <section className="mx-auto max-w-3xl">
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle className="text-lg" role="heading" aria-level={1}>
            Page not found
          </EmptyTitle>
          <EmptyDescription>This address does not match any page.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline" className={TOUCH_BUTTON}>
            <Link to="/">Back to documents</Link>
          </Button>
        </EmptyContent>
      </Empty>
    </section>
  );
}
