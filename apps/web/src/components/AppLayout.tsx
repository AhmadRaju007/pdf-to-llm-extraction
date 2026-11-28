import { Link, Outlet } from 'react-router';
import { ThemeMenu } from '@/components/ThemeMenu';

export function AppLayout() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex items-center justify-between border-b px-6 py-3">
        <Link to="/" className="text-base font-semibold">
          Extraction review
        </Link>
        <ThemeMenu />
      </header>
      <main className="p-6">
        <Outlet />
      </main>
    </div>
  );
}
