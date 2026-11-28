import type { RouteObject } from 'react-router';
import { ReadingLayout } from './components/ReadingLayout';
import { DocumentDetailPage } from './pages/DocumentDetailPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { NotFoundPage } from './pages/NotFoundPage';

export const routes: RouteObject[] = [
  {
    element: <ReadingLayout />,
    children: [
      { path: '/', element: <DocumentsPage /> },
      { path: '/documents/:id', element: <DocumentDetailPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
