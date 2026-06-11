/**
 * Regression guard for the double-toast bug introduced when the global
 * MutationCache.onError was added (web-20-F1/F2/web-24-F1 fix).
 *
 * Root cause: usePatchTemplate / useArchiveTemplate / useUnarchiveTemplate had no
 * hook-level onError, so MutationCache.onError fired (toast #1). The page-level
 * try/catch in TemplatesAdminPage also called push({ variant:'error' }) (toast #2).
 *
 * Fix (option a): add onError to each hook so the global MutationCache handler
 * skips them (mutation.options.onError != null → return). Remove the redundant
 * push() calls from the page-level catch — those blocks now only do cleanup
 * (console.error; setEditing on the save path).
 *
 * These tests use the REAL hook implementations wired to the REAL queryClient
 * singleton (which carries the global MutationCache) so the guard cannot be
 * fooled by mocked hooks.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { queryClient } from '@/api/queryClient';
import { useAlertStore } from '@/stores/alertStore';
import { usePatchTemplate } from '../usePatchTemplate';
import { useArchiveTemplate } from '../useArchiveTemplate';
import { useUnarchiveTemplate } from '../useUnarchiveTemplate';

// Use the REAL queryClient singleton — this is the one with the global
// MutationCache.onError wired. A fresh QueryClient would bypass the guard.
function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe('template mutation hooks — exactly one error toast on failure', () => {
  beforeEach(() => {
    useAlertStore.setState({ alerts: [] });
    // Clear any cached mutation state from the shared singleton between tests.
    queryClient.clear();
  });

  it('usePatchTemplate failure produces EXACTLY ONE error alert (no double-toast)', async () => {
    server.use(
      http.patch('/templates/:id', () =>
        HttpResponse.json({ message: 'Conflict' }, { status: 409 }),
      ),
    );

    const { result } = renderHook(
      () => usePatchTemplate(),
      { wrapper },
    );

    await act(async () => {
      result.current.mutate({ templateId: 't-1', body: { name: 'x' } });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const errorAlerts = useAlertStore.getState().alerts.filter(
      (a) => a.variant === 'error',
    );
    // Before the fix: 2 error alerts (global MutationCache + page-level catch).
    // After the fix: exactly 1 (hook onError; global skips because onError is defined).
    expect(errorAlerts).toHaveLength(1);
  });

  it('useArchiveTemplate failure produces EXACTLY ONE error alert (no double-toast)', async () => {
    server.use(
      http.post('/templates/:id/archive', () =>
        HttpResponse.json({ message: 'Not found' }, { status: 404 }),
      ),
    );

    const { result } = renderHook(
      () => useArchiveTemplate(),
      { wrapper },
    );

    await act(async () => {
      result.current.mutate('t-2');
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const errorAlerts = useAlertStore.getState().alerts.filter(
      (a) => a.variant === 'error',
    );
    expect(errorAlerts).toHaveLength(1);
  });

  it('useUnarchiveTemplate failure produces EXACTLY ONE error alert (no double-toast)', async () => {
    server.use(
      http.post('/templates/:id/unarchive', () =>
        HttpResponse.json({ message: 'Server error' }, { status: 500 }),
      ),
    );

    const { result } = renderHook(
      () => useUnarchiveTemplate(),
      { wrapper },
    );

    await act(async () => {
      result.current.mutate('t-3');
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const errorAlerts = useAlertStore.getState().alerts.filter(
      (a) => a.variant === 'error',
    );
    expect(errorAlerts).toHaveLength(1);
  });
});
