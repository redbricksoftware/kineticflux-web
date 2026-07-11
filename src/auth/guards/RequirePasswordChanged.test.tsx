import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { useAuthStore, type AuthStore, type AuthUser } from '@/auth/authStore';
import { RequirePasswordChanged } from './RequirePasswordChanged';

// Typed partial seed of the real store (zustand setState accepts Partial<State>).
function seedAuth(partial: Partial<AuthStore>): void {
  useAuthStore.setState(partial);
}

const BASE_USER: AuthUser = {
  userId: 'u-1',
  emailOrUserName: 'flagged@acme.com',
  name: 'Flagged User',
  preferredLanguage: 'en',
  preferredTheme: 'light',
  mustChangePassword: false,
};

function ChangePasswordCapture() {
  return <div data-testid="change-password-page">change password</div>;
}

function renderGuard(initialEntry = '/home') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/home"
          element={
            <RequirePasswordChanged>
              <div data-testid="protected">home</div>
            </RequirePasswordChanged>
          }
        />
        <Route path="/change-password" element={<ChangePasswordCapture />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RequirePasswordChanged', () => {
  beforeEach(() => {
    seedAuth({ user: BASE_USER });
  });

  // Extends the route-guard coverage near routes.tsx (PL-1, Task 9): a user
  // still flagged mustChangePassword must never reach the app shell — they
  // are bounced to /change-password regardless of which protected route they
  // try to land on.
  it('redirects a user flagged mustChangePassword away from /home to /change-password', () => {
    seedAuth({ user: { ...BASE_USER, mustChangePassword: true } });
    renderGuard('/home');

    expect(screen.getByTestId('change-password-page')).toBeInTheDocument();
    expect(screen.queryByTestId('protected')).toBeNull();
  });

  it('renders children when mustChangePassword is false', () => {
    seedAuth({ user: { ...BASE_USER, mustChangePassword: false } });
    renderGuard('/home');

    expect(screen.getByTestId('protected')).toBeInTheDocument();
    expect(screen.queryByTestId('change-password-page')).toBeNull();
  });

  it('renders children when there is no user yet (defaults to not-flagged)', () => {
    seedAuth({ user: null });
    renderGuard('/home');

    expect(screen.getByTestId('protected')).toBeInTheDocument();
  });
});
