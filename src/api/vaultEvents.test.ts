import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';

// Capture EventSource construction so the test can assert the URL the hook
// targets (and therefore which env-var base it read).
const esInstances: Array<{ url: string; close: () => void; addEventListener: () => void }> = [];

class MockEventSource {
  url: string;
  close = vi.fn();
  addEventListener = vi.fn();
  constructor(url: string) {
    this.url = url;
    esInstances.push(this);
  }
}

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { accessToken: string }) => unknown) =>
    selector({ accessToken: 'tok' }),
}));

describe('useVaultEventSource', () => {
  beforeEach(() => {
    esInstances.length = 0;
    vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('builds the vault events URL against VITE_API_BASE_URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://svc.example.test');
    // Re-import after stubbing the env so the module-level API_BASE picks it up.
    const { useVaultEventSource } = await import('./vaultEvents');
    renderHook(() => useVaultEventSource('org-1', true, () => {}));
    expect(esInstances).toHaveLength(1);
    expect(esInstances[0]!.url).toBe('https://svc.example.test/organizations/org-1/vault/events');
  });
});
