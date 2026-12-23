/**
 * Tests for the subscribe-after-trigger race fix (H50 / web-35-F1).
 *
 * The terminal `*.completed` SSE event can fire BEFORE the progress view's
 * EventSource connects (the operationId is only known after the POST returns,
 * so subscribe-then-trigger isn't possible). These tests assert that the poll
 * backstop resolves both progress views even when the SSE event never arrives.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/enums/index';
import { setMockVault, resetMockVaults, defaultVaultView } from '@/mocks/fixtures/vault';
import { MigrationProgressView } from './MigrationProgressView';
import { RotationProgressView } from './RotationProgressView';

// Keep the real SSE hook but make it a no-op — it never delivers any events.
// This simulates the race: terminal event published by svc BEFORE EventSource connects.
vi.mock('@/api/vaultEvents', () => ({
  useVaultEventSource: () => {
    // No events delivered — SSE is silent.
  },
}));

function wrapper() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 0 } },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

describe('MigrationProgressView — poll backstop resolves the spinner when SSE event is lost', () => {
  beforeEach(() => {
    resetMockVaults();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls onCompleted when vault status shows migrationPendingCount=0, even if SSE never fires', async () => {
    // Initially: migration in progress (pendingCount > 0).
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1,
      cacheState: 'cached',
      migrationPending: true,
      migrationPendingCount: 5,
      pendingKekVersion: null,
    });

    const onCompleted = vi.fn();
    const onFailed = vi.fn();

    render(
      <MigrationProgressView
        orgId="org-A"
        operationId="op-migrate-1"
        onCompleted={onCompleted}
        onFailed={onFailed}
        onLeave={vi.fn()}
      />,
      { wrapper: wrapper() },
    );

    // Spinner is showing — onCompleted has NOT been called yet.
    expect(onCompleted).not.toHaveBeenCalled();

    // Simulate svc completing the migration: migrationPendingCount drops to 0.
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1,
      cacheState: 'cached',
      migrationPending: false,
      migrationPendingCount: 0,
      pendingKekVersion: null,
    });

    // Advance past the poll interval so the backstop fires.
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });

    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('does NOT resolve when vault status poll returns a server error (transient error is ignored)', async () => {
    // Operation in progress at mount time.
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1,
      cacheState: 'cached',
      migrationPending: true,
      migrationPendingCount: 3,
      pendingKekVersion: null,
    });

    const onCompleted = vi.fn();
    const onFailed = vi.fn();

    // Override vault status to return 503 for all polls.
    server.use(
      http.get('/organizations/:orgId/vault/status', () =>
        HttpResponse.json({ message: 'vault unavailable' }, { status: 503 }),
      ),
    );

    render(
      <MigrationProgressView
        orgId="org-A"
        operationId="op-migrate-fail"
        onCompleted={onCompleted}
        onFailed={onFailed}
        onLeave={vi.fn()}
      />,
      { wrapper: wrapper() },
    );

    await act(async () => {
      vi.advanceTimersByTime(4000);
    });

    // A transient poll error should NOT resolve the view — spinner stays.
    expect(onCompleted).not.toHaveBeenCalled();
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('calls onCompleted only once even if the poll ticks multiple times after terminal state', async () => {
    // Start with migration already done (migrationPendingCount=0 from the start
    // — simulates svc completing before the progress view mounted).
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1,
      cacheState: 'cached',
      migrationPending: false,
      migrationPendingCount: 0,
      pendingKekVersion: null,
    });

    const onCompleted = vi.fn();
    const onFailed = vi.fn();

    render(
      <MigrationProgressView
        orgId="org-A"
        operationId="op-migrate-dedup"
        onCompleted={onCompleted}
        onFailed={onFailed}
        onLeave={vi.fn()}
      />,
      { wrapper: wrapper() },
    );

    // First poll tick should resolve.
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1), { timeout: 2000 });

    // Further ticks must NOT call onCompleted again.
    await act(async () => {
      vi.advanceTimersByTime(8000);
    });
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });
});

describe('RotationProgressView — poll backstop resolves the spinner when SSE event is lost', () => {
  beforeEach(() => {
    resetMockVaults();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls onCompleted when vault status shows pendingKekVersion=null, even if SSE never fires', async () => {
    // Initially: rotation in progress (pendingKekVersion is non-null).
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1,
      cacheState: 'cached',
      migrationPending: false,
      migrationPendingCount: 0,
      pendingKekVersion: 2,
    });

    const onCompleted = vi.fn();
    const onFailed = vi.fn();

    render(
      <RotationProgressView
        orgId="org-A"
        operationId="op-rotate-1"
        onCompleted={onCompleted}
        onFailed={onFailed}
        onLeave={vi.fn()}
      />,
      { wrapper: wrapper() },
    );

    // Spinner is showing — onCompleted has NOT been called yet.
    expect(onCompleted).not.toHaveBeenCalled();

    // Simulate svc completing the rotation: pendingKekVersion clears.
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 2,
      cacheState: 'cached',
      migrationPending: false,
      migrationPendingCount: 0,
      pendingKekVersion: null,
    });

    // Advance past the poll interval so the backstop fires.
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });

    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('calls onCompleted only once even if the poll ticks multiple times after terminal state', async () => {
    // Start with rotation already done (pendingKekVersion=null from mount —
    // simulates svc completing before the progress view appeared).
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 2,
      cacheState: 'cached',
      migrationPending: false,
      migrationPendingCount: 0,
      pendingKekVersion: null,
    });

    const onCompleted = vi.fn();
    const onFailed = vi.fn();

    render(
      <RotationProgressView
        orgId="org-A"
        operationId="op-rotate-dedup"
        onCompleted={onCompleted}
        onFailed={onFailed}
        onLeave={vi.fn()}
      />,
      { wrapper: wrapper() },
    );

    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1), { timeout: 2000 });

    // Further poll ticks must NOT call onCompleted again.
    await act(async () => {
      vi.advanceTimersByTime(8000);
    });
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });
});

describe('MigrationProgressView — poller interval is proactively cleared on resolution (not just at unmount)', () => {
  beforeEach(() => {
    resetMockVaults();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('the effect re-runs with enabled=false after resolution, not just at unmount', async () => {
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1,
      cacheState: 'cached',
      migrationPending: false,
      migrationPendingCount: 0,
      pendingKekVersion: null,
    });

    // Capture the setInterval return value (the id) so we can check whether
    // clearInterval was called with THAT specific id before unmount.
    const intervalIds: ReturnType<typeof setInterval>[] = [];
    const origSetInterval = globalThis.setInterval.bind(globalThis);
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval').mockImplementation(
      (...args: Parameters<typeof setInterval>) => {
        const id = origSetInterval(...args);
        intervalIds.push(id);
        return id;
      },
    );

    const clearedIds: ReturnType<typeof setInterval>[] = [];
    const origClearInterval = globalThis.clearInterval.bind(globalThis);
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval').mockImplementation(
      (...args: Parameters<typeof clearInterval>) => {
        clearedIds.push(args[0] as ReturnType<typeof setInterval>);
        origClearInterval(...args);
      },
    );

    const onCompleted = vi.fn();

    const { unmount } = render(
      <MigrationProgressView
        orgId="org-A"
        operationId="op-migrate-effect-rerun"
        onCompleted={onCompleted}
        onFailed={vi.fn()}
        onLeave={vi.fn()}
      />,
      { wrapper: wrapper() },
    );

    // The poller's setInterval call should have registered an id.
    // (React may also call setInterval for internal purposes — that's fine.)
    expect(intervalIds.length).toBeGreaterThan(0);
    const pollerIntervalId = intervalIds[intervalIds.length - 1]!;

    // Tick to trigger resolution.
    await act(async () => { vi.advanceTimersByTime(4000); });
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1), { timeout: 2000 });

    // With the fix: setPollerActive(false) causes a re-render, the useEffect dep
    // [orgId, enabled=false] changes, cleanup runs → clearInterval(pollerIntervalId).
    // Without the fix: enabled stays true, effect never re-runs, clearInterval
    // is NOT called until unmount.
    expect(clearedIds).toContain(pollerIntervalId);

    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
    unmount();
  });
});

describe('RotationProgressView — poller interval is proactively cleared on resolution (not just at unmount)', () => {
  beforeEach(() => {
    resetMockVaults();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('the effect re-runs with enabled=false after resolution, not just at unmount', async () => {
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 2,
      cacheState: 'cached',
      migrationPending: false,
      migrationPendingCount: 0,
      pendingKekVersion: null,
    });

    const intervalIds: ReturnType<typeof setInterval>[] = [];
    const origSetInterval = globalThis.setInterval.bind(globalThis);
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval').mockImplementation(
      (...args: Parameters<typeof setInterval>) => {
        const id = origSetInterval(...args);
        intervalIds.push(id);
        return id;
      },
    );

    const clearedIds: ReturnType<typeof setInterval>[] = [];
    const origClearInterval = globalThis.clearInterval.bind(globalThis);
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval').mockImplementation(
      (...args: Parameters<typeof clearInterval>) => {
        clearedIds.push(args[0] as ReturnType<typeof setInterval>);
        origClearInterval(...args);
      },
    );

    const onCompleted = vi.fn();

    const { unmount } = render(
      <RotationProgressView
        orgId="org-A"
        operationId="op-rotate-effect-rerun"
        onCompleted={onCompleted}
        onFailed={vi.fn()}
        onLeave={vi.fn()}
      />,
      { wrapper: wrapper() },
    );

    expect(intervalIds.length).toBeGreaterThan(0);
    const pollerIntervalId = intervalIds[intervalIds.length - 1]!;

    await act(async () => { vi.advanceTimersByTime(4000); });
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1), { timeout: 2000 });

    // The poller interval must be cleared before unmount.
    expect(clearedIds).toContain(pollerIntervalId);

    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
    unmount();
  });
});

describe('MigrationProgressView — renders progress title on mount', () => {
  beforeEach(() => {
    resetMockVaults();
  });

  it('renders the progress title', () => {
    setMockVault('org-A', {
      ...defaultVaultView(),
      status: OrgVaultStatusENUM.ACTIVE,
      kekVersion: 1,
      cacheState: 'cached',
      migrationPending: true,
      migrationPendingCount: 2,
      pendingKekVersion: null,
    });

    render(
      <MigrationProgressView
        orgId="org-A"
        operationId="op-title"
        onCompleted={vi.fn()}
        onFailed={vi.fn()}
        onLeave={vi.fn()}
      />,
      { wrapper: wrapper() },
    );

    // i18n is active in tests; the key resolves to the English string.
    expect(screen.getByText('Migrating secrets…')).toBeInTheDocument();
  });
});

describe('when nothing is heard of the operation (web-059-05, web-060-03)', () => {
  const view = { ...defaultVaultView(), status: OrgVaultStatusENUM.ACTIVE, kekVersion: 1, cacheState: 'cached' as const };
  beforeEach(() => {
    resetMockVaults();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => vi.useRealTimers());
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it('a rotation whose failure was missed can be left', async () => {
    setMockVault('org-A', { ...view, pendingKekVersion: 2 });
    const onLeave = vi.fn();
    render(<RotationProgressView orgId="org-A" operationId="op" onCompleted={vi.fn()} onFailed={vi.fn()} onLeave={onLeave} />, { wrapper: wrapper() });
    await wait(20_000);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await wait(12_000);
    expect(screen.getByRole('alert')).toHaveTextContent(/nothing has been heard of the rotation/i);
    screen.getByRole('button', { name: 'Close' }).click();
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('a migration that still gets on is not taken for a stopped one', async () => {
    setMockVault('org-A', { ...view, migrationPending: true, migrationPendingCount: 5 });
    render(<MigrationProgressView orgId="org-A" operationId="op" onCompleted={vi.fn()} onFailed={vi.fn()} onLeave={vi.fn()} />, { wrapper: wrapper() });
    await wait(20_000);
    setMockVault('org-A', { ...view, migrationPending: true, migrationPendingCount: 2 });
    await wait(20_000);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await wait(40_000);
    expect(screen.getByRole('alert')).toHaveTextContent(/nothing has been heard of the migration/i);
  });
});
