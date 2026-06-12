import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { VaultSSEEvent, VaultEventHandler } from '@/api/vaultEvents';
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

function emitMigrationCompleted(operationId: string) {
  const event: VaultSSEEvent = {
    type: 'migration.completed',
    operationId,
    timestamp: new Date().toISOString(),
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

  it('ignores completion events for a different operationId (wrong-op guard)', async () => {
    // web-35-F6: emit with a DIFFERENT operationId first — the wizard must NOT
    // close. Then emit with the correct one — wizard must close.
    capturedHandlers.length = 0;
    server.use(
      http.post('/organizations/:orgId/vault/migrate', () =>
        HttpResponse.json({ operationId: FIXED_OPERATION_ID }, { status: 202 }),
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
    // Wrong operationId — should not close
    emitMigrationCompleted('WRONG-OP');
    expect(onClose).not.toHaveBeenCalled();
    // Correct operationId — should close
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
});
