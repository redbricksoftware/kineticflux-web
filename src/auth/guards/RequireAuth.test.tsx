import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { useAuthStore, type AuthStore } from '@/auth/authStore';
import { RequireAuth } from './RequireAuth';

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
});
