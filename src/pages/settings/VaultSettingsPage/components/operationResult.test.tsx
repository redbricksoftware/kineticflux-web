/** The last event is missed; svc keeps how the operation ended (web-059-05, web-060-03). */
import { act, render, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VaultSSEEvent } from '@/api/vaultEvents';
import type { VaultOperation } from '@/api/vaultOperations';
import { server } from '@/mocks/server';
import { defaultVaultView, mockVaultOperation, resetMockVaults, setMockVault, setMockVaultOperation } from '@/mocks/fixtures/vault';
import { MigrationProgressView } from './MigrationProgressView';
import { RotationProgressView } from './RotationProgressView';

let send: (event: VaultSSEEvent) => void;
vi.mock('@/api/vaultEvents', () => ({
  useVaultEventSource: (_orgId: string, _enabled: boolean, onEvent: (event: VaultSSEEvent) => void) => {
    send = onEvent;
  },
}));

const onCompleted = vi.fn();
const onFailed = vi.fn();

function show(kind: VaultOperation['kind']) {
  const View = kind === 'rotation' ? RotationProgressView : MigrationProgressView;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <View orgId="org-A" operationId="op-1" onCompleted={onCompleted} onFailed={onFailed} onLeave={vi.fn()} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetMockVaults();
  setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached', pendingKekVersion: 2, migrationPending: true, migrationPendingCount: 3 });
});

describe.each(['rotation', 'migration'] as const)('a %s that nobody told the end of', (kind) => {
  it.each<[string, Partial<VaultOperation>, RegExp]>([
    ['failed', { status: 'failed', error: { code: 'VAULT_UNREACHABLE', message: 'raw' } }, /encryption service can't be reached/],
    ['failed on a secret', { status: 'failed', error: { code: 'SECRET_UNREADABLE', message: 'raw', secrets: [{ secretRefId: 's', name: 'Stripe', isActive: true }] } }, /can't be decrypted with the current key: Stripe\./],
    ['failed for a reason without a text', { status: 'failed', error: { code: 'OTHER', message: 'as svc says' } }, /^as svc says$/],
    ['was given up', { status: 'given_up' }, /The server stopped/],
  ])('%s: says so', async (_name, over, text) => {
    setMockVaultOperation('org-A', mockVaultOperation({ kind, ...over }));
    show(kind);
    await waitFor(() => expect(onFailed).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(text)));
    expect(onCompleted).not.toHaveBeenCalled();
  });

  it('was given up, but had finished just before: is done', async () => {
    setMockVault('org-A', { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 2, cacheState: 'cached' });
    setMockVaultOperation('org-A', mockVaultOperation({ kind, status: 'given_up' }));
    show(kind);
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('succeeded: is done, whatever is still to do in the vault', async () => {
    setMockVaultOperation('org-A', mockVaultOperation({ kind, status: 'succeeded' }));
    show(kind);
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
  });

  it('tells the reason that svc kept, not the text of the event', async () => {
    setMockVaultOperation('org-A', mockVaultOperation({ kind }));
    show(kind);
    setMockVaultOperation('org-A', mockVaultOperation({ kind, status: 'failed', error: { code: 'VAULT_LOCKED', message: 'raw' } }));
    act(() => send({ type: `${kind}.failed`, operationId: 'op-1', error: 'raw', timestamp: '' }));
    await waitFor(() => expect(onFailed).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/The vault is locked/)));
  });

  it('tells the text of the event with an older svc, which it asks only once', async () => {
    let asked = 0;
    server.use(http.get('/organizations/:orgId/vault/operations/:id', () => { asked++; return new HttpResponse(null, { status: 404 }); }));
    show(kind);
    await waitFor(() => expect(asked).toBe(1));
    act(() => send({ type: `${kind}.failed`, operationId: 'op-1', error: 'raw', timestamp: '' }));
    await waitFor(() => expect(onFailed).toHaveBeenCalledExactlyOnceWith('raw'));
    expect(asked).toBeLessThanOrEqual(2);
  });
});

it('a migration that could not do all says how many', async () => {
  setMockVaultOperation('org-A', mockVaultOperation({ kind: 'migration', status: 'failed', done: 5, failed: 2, total: 7, error: { code: 'MIGRATION_INCOMPLETE', message: 'raw' } }));
  show('migration');
  await waitFor(() => expect(onCompleted).toHaveBeenCalledExactlyOnceWith(2));
  expect(onFailed).not.toHaveBeenCalled();
});
