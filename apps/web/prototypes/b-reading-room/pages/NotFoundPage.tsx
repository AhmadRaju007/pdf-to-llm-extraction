import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="grid justify-items-start gap-3">
      <h1 className="font-heading text-3xl font-medium tracking-tight">Page not found</h1>
      <Link to="/" className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4 lg:min-h-0">
        Back to documents
      </Link>
    </section>
  );
}
