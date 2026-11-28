import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section>
      <h2 className="text-lg font-medium">Page not found</h2>
      <Link to="/" className="text-sm underline">
        Back to documents
      </Link>
    </section>
  );
}
