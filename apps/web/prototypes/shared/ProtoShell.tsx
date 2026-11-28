import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider, useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MODE_STORAGE_KEY } from '@/theme/themes';
import { ThemeProvider as AppThemeProvider } from '@/theme/ThemeProvider';
import {
  postLocation,
  postReady,
  readInitialMode,
  readInitialPath,
  registerModeListener,
  registerNavigate,
  registerReset,
  startFrameProtocol,
} from './frame';
import { installMockApi, resetMockApi } from './mock-api';

interface ProtoShellProps {
  routes: RouteObject[];
  /** The value of data-theme on <html>, for example "neutral". */
  themeId: string;
  /** Used for the next-themes storage key so options never collide. */
  optionId: string;
  /**
   * Wrap with the real app ThemeProvider instead of a plain next-themes one. Only the baseline needs
   * this: the real app layout contains ThemeMenu, which calls useAppTheme.
   */
  useAppThemeProvider?: boolean;
}

/** The app ThemeProvider reads the mode from storage, so write the mode the outer page asked for. */
function storeModeForAppThemeProvider(): void {
  try {
    window.localStorage.setItem(MODE_STORAGE_KEY, readInitialMode());
  } catch {
    // Storage can be blocked; the app provider then falls back to the viewer's system mode.
  }
}

function createProtoQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: true } },
  });
}

/** Keeps next-themes (and so the sonner toaster) in step with the mode the outer page sets. */
function ModeBridge() {
  const { setTheme } = useTheme();
  useEffect(() => registerModeListener((mode) => setTheme(mode)), [setTheme]);
  return null;
}

export function ProtoShell({ routes, themeId, optionId, useAppThemeProvider = false }: ProtoShellProps) {
  const [runtime] = useState(() => {
    installMockApi();
    startFrameProtocol();
    if (useAppThemeProvider) storeModeForAppThemeProvider();
    document.documentElement.dataset.theme = themeId;
    return {
      queryClient: createProtoQueryClient(),
      router: createMemoryRouter(routes, { initialEntries: [readInitialPath()] }),
    };
  });
  const { queryClient, router } = runtime;

  useEffect(() => {
    const stopNavigate = registerNavigate((path) => {
      void router.navigate(path, { replace: true });
    });
    const stopReset = registerReset(() => {
      resetMockApi();
      void queryClient.invalidateQueries();
    });
    const stopLocation = router.subscribe((routerState) => {
      postLocation(routerState.location.pathname + routerState.location.search);
    });
    postLocation(router.state.location.pathname + router.state.location.search);
    postReady();
    return () => {
      stopNavigate();
      stopReset();
      stopLocation();
    };
  }, [router, queryClient]);

  const content = (
    <>
      <ModeBridge />
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
        <Toaster />
      </QueryClientProvider>
    </>
  );

  if (useAppThemeProvider) return <AppThemeProvider>{content}</AppThemeProvider>;

  return (
    <ThemeProvider
      attribute="class"
      storageKey={`proto-${optionId}-mode`}
      defaultTheme={readInitialMode()}
      enableSystem={false}
      themes={['light', 'dark']}
      disableTransitionOnChange
    >
      {content}
    </ThemeProvider>
  );
}
