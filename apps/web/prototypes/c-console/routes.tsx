import type { RouteObject } from 'react-router';
import { ConsoleLayout } from './components/ConsoleLayout';
import { DocumentDetailPage } from './pages/DocumentDetailPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { NotFoundPage } from './pages/NotFoundPage';

export const routes: RouteObject[] = [
  {
    element: <ConsoleLayout />,
    children: [
      { path: '/', element: <DocumentsPage /> },
      { path: '/documents/:id', element: <DocumentDetailPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
