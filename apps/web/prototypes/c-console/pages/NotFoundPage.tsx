import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <section className="grid h-full content-start gap-3 p-6">
      <h1 className="font-heading text-xl font-semibold">Page not found</h1>
      <div>
        <Button asChild variant="outline" className="max-lg:h-11">
          <Link to="/">Back to documents</Link>
        </Button>
      </div>
    </section>
  );
}
