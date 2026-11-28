import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { DocumentDetail, ValueView } from '@lomi/core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { TooltipProvider } from '@/components/ui/tooltip';
import { routes } from '@/routes';
import { ThemeProvider } from '@/theme/ThemeProvider';

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export const ok = (data: unknown, status = 200) => json({ success: true, data }, status);
export const fail = (status: number, code: string, message: string) =>
  json({ success: false, data: null, message, code }, status);

export type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;

/** Stubs fetch; the handler receives the parsed URL so tests can route on path and query. */
export function mockApi(handler: Handler) {
  const spy = vi.fn<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>(async (input, init) =>
    handler(new URL(String(input)), init),
  );
  vi.stubGlobal('fetch', spy);
  return spy;
}

export function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

export function makeValue(over: Partial<ValueView> & Pick<ValueView, 'id' | 'field'>): ValueView {
  return {
    fieldType: 'string',
    label: over.field,
    value: 'v',
    rawValue: 'v',
    evidence: 'q',
    evidenceStart: null,
    evidenceEnd: null,
    gap: null,
    changeReason: null,
    state: 'pending',
    review: null,
    previous: null,
    ...over,
  };
}

export function makeDetail(over: Partial<DocumentDetail> = {}): DocumentDetail {
  return {
    id: 'doc-1',
    type: 'invoice',
    title: 'acme.pdf',
    currentVersion: 2,
    isCurrent: true,
    version: {
      id: 'ver-2',
      version: 2,
      status: 'extracted',
      attempt: 1,
      errorCode: null,
      errorMessage: null,
      warnings: [],
      parser: 'unpdf',
      parsedText: '',
      createdAt: '2026-01-01T00:00:00.000Z',
      extractedAt: '2026-01-01T00:01:00.000Z',
    },
    versions: [
      { version: 2, status: 'extracted', createdAt: '2026-01-02T00:00:00.000Z' },
      { version: 1, status: 'extracted', createdAt: '2026-01-01T00:00:00.000Z' },
    ],
    values: [],
    summary: { changed: 0, carriedOver: 0, pending: 0, approved: 0, corrected: 0, gaps: 0, baselineVersion: null },
    ...over,
  };
}
