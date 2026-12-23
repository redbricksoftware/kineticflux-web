/**
 * Shared render helper for components that need Router + QueryClient + i18n.
 *
 * Usage:
 *   renderWithProviders(<MyComponent />)
 *   renderWithProviders(<MyComponent />, { initialEntries: ['/flows/123'] })
 *
 * i18n is initialised once in `setup.ts` via `setupI18nForTests()`, so it is
 * always available by the time any test runs.  Calling `renderWithProviders`
 * simply ensures the React component tree has a MemoryRouter and a fresh
 * QueryClient — the two providers that most tests are missing.
 */
import type { ReactNode } from 'react';
import { render, type RenderOptions } from '@testing-library/react';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { newQueryCache } from '@/api/queryClient';
import { holdWhileRunning } from '@/lib/unsavedWork';

interface Options extends RenderOptions {
  /** Initial URL entries for the MemoryRouter. Defaults to ['/']. */
  initialEntries?: string[];
}

export function renderWithProviders(
  ui: ReactNode,
  { initialEntries = ['/'], ...renderOptions }: Options = {},
) {
  const queryClient = new QueryClient({
    queryCache: newQueryCache(),
    mutationCache: new MutationCache(holdWhileRunning),
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  function Providers({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={initialEntries}>
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </MemoryRouter>
    );
  }

  return {
    ...render(ui, { wrapper: Providers, ...renderOptions }),
    queryClient,
  };
}
