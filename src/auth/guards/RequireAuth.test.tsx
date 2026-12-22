import { afterEach, describe, it, expect, beforeEach, beforeAll, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { setupI18nForTests } from '@/i18n/testUtils';
import { useAuthStore, type AuthStore } from '@/auth/authStore';
import { RequireAuth } from './RequireAuth';

beforeAll(() => {
  setupI18nForTests();
});

// Typed partial seed of the real store (zustand setState accepts Partial<State>).
function seedAuth(partial: Partial<AuthStore>): void {
  useAuthStore.setState(partial);
}

function LoginCapture() {
  const location = useLocation();
  return (
    <div data-testid="login-page">
      login
      <div data-testid="location-search">{location.search}</div>
    </div>
  );
}

function renderGuard(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="*"
          element={
            <RequireAuth>
              <div data-testid="protected">secret</div>
            </RequireAuth>
          }
        />
        <Route path="/login" element={<LoginCapture />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RequireAuth', () => {
  beforeEach(() => {
    seedAuth({ isAuthenticated: false, accessToken: null });
  });

  it('redirects unauthenticated users to /login and does not render children', () => {
    renderGuard('/flows/abc?tab=editor');

    expect(screen.getByTestId('login-page')).toBeInTheDocument();
    expect(screen.queryByTestId('protected')).toBeNull();
  });

  it('encodes the original path and query string into the redirect param', () => {
    renderGuard('/flows/abc?tab=editor&x=1');

    const params = new URLSearchParams(screen.getByTestId('location-search').textContent ?? '');
    expect(params.get('redirect')).toBe('/flows/abc?tab=editor&x=1');
  });

  it('encodes a path with no query string as just the pathname', () => {
    renderGuard('/settings/profile');

    const params = new URLSearchParams(screen.getByTestId('location-search').textContent ?? '');
    expect(params.get('redirect')).toBe('/settings/profile');
  });

  it('renders children without redirecting when authenticated', () => {
    seedAuth({ isAuthenticated: true, accessToken: 'token-abc' });
    renderGuard('/flows/abc');

    expect(screen.getByTestId('protected')).toBeInTheDocument();
    expect(screen.queryByTestId('login-page')).toBeNull();
  });

  // RES-WEB-1: an unauthenticated + dbUnavailable session (rehydrate() hit a
  // backing-store outage, not an invalid cookie) must NOT look identical to a
  // genuine logged-out bounce to /login — that reads as a false "you were
  // logged out" during an svc outage.
  describe('dbUnavailable (RES-WEB-1 outage affordance)', () => {
    it('does not redirect to /login when unauthenticated but dbUnavailable', () => {
      seedAuth({ isAuthenticated: false, accessToken: null, dbUnavailable: true });
      renderGuard('/flows/abc?tab=editor');

      expect(screen.queryByTestId('login-page')).toBeNull();
      expect(screen.queryByTestId('protected')).toBeNull();
    });

    it('renders a localized outage message with a reload action', () => {
      seedAuth({ isAuthenticated: false, accessToken: null, dbUnavailable: true });
      renderGuard('/flows/abc');

      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /reload/i })).toBeInTheDocument();
    });

    describe('tries again by itself (web-904)', () => {
      const rehydrate = vi.fn(() => Promise.resolve());
      const back = { online: () => window.dispatchEvent(new Event('online')), 'the return to the tab': () => document.dispatchEvent(new Event('visibilitychange')) };
      let shown: () => void;
      beforeEach(() => {
        vi.useFakeTimers();
        rehydrate.mockClear();
        seedAuth({ isAuthenticated: false, accessToken: null, dbUnavailable: true, rehydrate });
        shown = renderGuard('/flows/abc').unmount;
      });
      afterEach(() => {
        vi.useRealTimers();
        useAuthStore.setState(useAuthStore.getInitialState());
      });

      it.each(Object.entries(back))('on %s, and shows the page when that works', (_, event) => {
        rehydrate.mockImplementationOnce(() => {
          seedAuth({ isAuthenticated: true, accessToken: 'token-abc', dbUnavailable: false });
          return Promise.resolve();
        });
        vi.advanceTimersByTime(60_000);
        expect(rehydrate).not.toHaveBeenCalled();
        act(() => {
          event();
          vi.advanceTimersByTime(0);
        });
        expect(screen.getByTestId('protected')).toBeInTheDocument();
      });

      it('with a pause between two tries, for svc allows 10 a minute, but no event is lost', () => {
        for (let i = 0; i < 60; i++) {
          back.online();
          back['the return to the tab']();
          vi.advanceTimersByTime(1_000);
        }
        expect(rehydrate.mock.calls.length).toBeGreaterThanOrEqual(5);
        expect(rehydrate.mock.calls.length).toBeLessThanOrEqual(6);
        rehydrate.mockClear();
        vi.advanceTimersByTime(60_000);
        expect(rehydrate.mock.calls.length).toBeLessThanOrEqual(1);
      });

      // The limit is for the address, and in an outage every tab shows this page (web-905-06).
      it('the pause is one for all tabs', () => {
        shown();
        const channels: object[] = [];
        const told = vi.fn();
        vi.stubGlobal('BroadcastChannel', class {
          constructor(name: string) { if (name === 'kf-session-retry') channels.push(this); }
          postMessage = told;
          close() {}
        });
        shown = renderGuard('/flows/abc').unmount;
        vi.unstubAllGlobals();
        const otherTabTries = () => channels.forEach((c) => (c as BroadcastChannel).onmessage?.(new MessageEvent("message")));

        vi.advanceTimersByTime(20_000);
        otherTabTries();
        back.online(); // waits for the end of that pause
        vi.advanceTimersByTime(9_000);
        otherTabTries(); // the pause starts anew
        vi.advanceTimersByTime(9_000);
        expect(rehydrate).not.toHaveBeenCalled();
        expect(told).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1_000);
        expect(rehydrate).toHaveBeenCalledTimes(1);
        expect(told).toHaveBeenCalledTimes(1);
      });

      it('not when the tab is left, nor after the page is gone', () => {
        vi.advanceTimersByTime(60_000);
        const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        back['the return to the tab']();
        state.mockRestore();
        shown();
        back.online();
        vi.advanceTimersByTime(60_000);
        expect(rehydrate).not.toHaveBeenCalled();
      });
    });

    it('renders children when authenticated even if dbUnavailable is stale-true', () => {
      // A mid-session proactive-refresh outage (useTokenRefresh) sets
      // dbUnavailable while the user is still authenticated on their
      // not-yet-expired token — must not interrupt them.
      seedAuth({ isAuthenticated: true, accessToken: 'token-abc', dbUnavailable: true });
      renderGuard('/flows/abc');

      expect(screen.getByTestId('protected')).toBeInTheDocument();
    });

    it('redirects to /login as before when unauthenticated and dbUnavailable is false', () => {
      seedAuth({ isAuthenticated: false, accessToken: null, dbUnavailable: false });
      renderGuard('/flows/abc');

      expect(screen.getByTestId('login-page')).toBeInTheDocument();
    });
  });
});
