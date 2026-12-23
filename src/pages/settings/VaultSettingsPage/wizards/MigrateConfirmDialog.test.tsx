import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultVaultView, mockVaultOperation, resetMockVaults, setMockVault, setMockVaultOperation } from '@/mocks/fixtures/vault';
import type { VaultSSEEvent, VaultEventHandler } from '@/api/vaultEvents';
import { useAlertStore } from '@/stores/alertStore';
import { MigrateConfirmDialog } from './MigrateConfirmDialog';

// Mock useVaultEventSource so the MigrationProgressView SSE subscription does
// not make a real network request. Tests can call emitMigrationCompleted() to
// drive the wizard forward without a live stream.
const capturedHandlers: VaultEventHandler[] = [];
vi.mock('@/api/vaultEvents', () => ({
  useVaultEventSource: (
    _orgId: string,
    enabled: boolean,
    onEvent: VaultEventHandler,
  ) => {
    if (enabled) capturedHandlers.push(onEvent);
  },
}));

function emitMigrationCompleted(operationId: string, counts: { failed?: number } = {}) {
  const event: VaultSSEEvent = {
    type: 'migration.completed',
    operationId,
    timestamp: new Date().toISOString(),
    ...counts,
  };
  capturedHandlers.forEach((h) => h(event));
}

const FIXED_OPERATION_ID = 'mock-migrate-op-test';

describe('MigrateConfirmDialog', () => {
  it('confirms then calls onClose', async () => {
    capturedHandlers.length = 0;
    // Override the global migrate handler to return a fixed operationId so we
    // can drive the SSE completion event with the exact same ID.
    server.use(
      http.post('/organizations/:orgId/vault/migrate', () =>
        HttpResponse.json({ operationId: FIXED_OPERATION_ID }, { status: 202 }),
      ),
    );
    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MigrateConfirmDialog open orgId="org-A" pendingCount={4} onClose={onClose} />
      </QueryClientProvider>,
    );
    // The title key is `wizard.migrate.title` with interpolation `{{count}}`.
    // i18next renders the count via the interpolation: "4".
    expect(screen.getByText(/4|wizard\.migrate\.title/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /wizard\.migrate\.cta|^migrate$/i }));
    // Wait for MigrationProgressView to mount and register its event handler.
    await waitFor(() => expect(capturedHandlers.length).toBeGreaterThan(0));
    emitMigrationCompleted(FIXED_OPERATION_ID);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('goes on with a migration that svc began although its answer was lost', async () => {
    capturedHandlers.length = 0;
    setMockVault('org-A', { ...defaultVaultView(), migrationPending: true, migrationPendingCount: 4 });
    setMockVaultOperation('org-A', mockVaultOperation({ kind: 'migration' }));
    server.use(http.post('/organizations/:orgId/vault/migrate', () => HttpResponse.error()));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MigrateConfirmDialog open orgId="org-A" pendingCount={4} onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: /^migrate$/i }));
    expect(await screen.findByText('Migrating secrets…')).toBeInTheDocument();
    resetMockVaults();
  });

  it('ignores completion events for a different operationId (wrong-op guard)', async () => {
    // web-35-F6: emit with a DIFFERENT operationId first — the wizard must NOT
    // close from SSE. Then emit with the correct one — wizard must close.
    // Note: set migrationPendingCount > 0 so the poll backstop does not fire
    // immediately and confound the SSE operationId filter test.
    capturedHandlers.length = 0;
    server.use(
      http.post('/organizations/:orgId/vault/migrate', () =>
        HttpResponse.json({ operationId: FIXED_OPERATION_ID }, { status: 202 }),
      ),
      // Keep pending > 0 so the poller backstop does not call onCompleted
      // before we exercise the wrong-op SSE path.
      http.get('/organizations/:orgId/vault/status', () =>
        HttpResponse.json({
          status: 'ACTIVE',
          kekVersion: 1,
          cacheState: 'cached',
          migrationPending: true,
          migrationPendingCount: 4,
          pendingKekVersion: null,
        }),
      ),
    );
    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MigrateConfirmDialog open orgId="org-A" pendingCount={2} onClose={onClose} />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: /wizard\.migrate\.cta|^migrate$/i }));
    await waitFor(() => expect(capturedHandlers.length).toBeGreaterThan(0));
    // Wrong operationId — handler should filter it out, wizard must NOT close
    emitMigrationCompleted('WRONG-OP');
    // Give React a tick to process any state changes from the wrong-op emission
    await new Promise((r) => setTimeout(r, 50));
    expect(onClose).not.toHaveBeenCalled();
    // Correct operationId — wizard must close
    emitMigrationCompleted(FIXED_OPERATION_ID);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('invalidates both vault and secret-refs queries on success', async () => {
    capturedHandlers.length = 0;
    server.use(
      http.post('/organizations/:orgId/vault/migrate', () =>
        HttpResponse.json({ operationId: FIXED_OPERATION_ID }, { status: 202 }),
      ),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={qc}>
        <MigrateConfirmDialog open orgId="org-A" pendingCount={4} onClose={onClose} />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: /wizard\.migrate\.cta|^migrate$/i }));
    await waitFor(() => expect(capturedHandlers.length).toBeGreaterThan(0));
    emitMigrationCompleted(FIXED_OPERATION_ID);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    // Component code uses camelCase 'secretRefs' for the query key.
    const keys = invalidateSpy.mock.calls.map(c => (c[0] as { queryKey?: unknown })?.queryKey);
    expect(keys).toContainEqual(['vault', 'org-A']);
    expect(keys).toContainEqual(['secretRefs', 'org-A']);
  });

  it('does not call it complete when secrets failed, and can try again (web-059-04, web-060-04)', async () => {
    capturedHandlers.length = 0;
    let started = 0;
    server.use(
      http.post('/organizations/:orgId/vault/migrate', () => HttpResponse.json({ operationId: `op-${++started}` }, { status: 202 })),
      http.get('/organizations/:orgId/vault/status', () =>
        HttpResponse.json({ status: 'ACTIVE', kekVersion: 1, cacheState: 'cached', migrationPending: true, migrationPendingCount: 4, pendingKekVersion: null })),
    );
    useAlertStore.setState({ alerts: [] });
    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    render(<QueryClientProvider client={qc}><MigrateConfirmDialog open orgId="org-A" pendingCount={4} onClose={onClose} /></QueryClientProvider>);
    await userEvent.click(screen.getByRole('button', { name: 'Migrate' }));
    await waitFor(() => expect(capturedHandlers.length).toBeGreaterThan(0));
    act(() => emitMigrationCompleted('op-1', { failed: 3 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('3 secrets could not be migrated.');
    expect(onClose).not.toHaveBeenCalled();
    expect(useAlertStore.getState().alerts).toEqual([]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['vault', 'org-A'] });

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Migrating secrets…');
    act(() => emitMigrationCompleted('op-2', { failed: 0 }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(useAlertStore.getState().alerts).toMatchObject([{ variant: 'success' }]);
  });
});
