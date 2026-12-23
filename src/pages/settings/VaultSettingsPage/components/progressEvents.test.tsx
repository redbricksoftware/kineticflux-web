import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import type { VaultSSEEvent } from '@/api/vaultEvents';
import { MigrationProgressView } from './MigrationProgressView';
import { RotationProgressView } from './RotationProgressView';

let send: (event: VaultSSEEvent) => void;
vi.mock('@/api/vaultEvents', () => ({
  useVaultEventSource: (_orgId: string, _enabled: boolean, onEvent: (event: VaultSSEEvent) => void) => {
    send = onEvent;
  },
}));

beforeEach(() => vi.clearAllMocks());

// The page can subscribe only after the start has been told.
it.each([
  ['rotation.progress', RotationProgressView, { rewrapped: 5, total: 20 }],
  ['migration.progress', MigrationProgressView, { migrated: 5, total: 20 }],
])('shows how far it is from the first %s on, without a start (web-911-02)', (type, View, numbers) => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <View orgId="org-A" operationId="op-1" onCompleted={vi.fn()} onFailed={vi.fn()} onLeave={vi.fn()} />
    </QueryClientProvider>,
  );
  expect(screen.queryByText(/25/)).not.toBeInTheDocument();
  act(() => send({ type, operationId: 'op-1', ...numbers } as unknown as VaultSSEEvent));
  expect(screen.getByText(/25/)).toBeInTheDocument();
});
