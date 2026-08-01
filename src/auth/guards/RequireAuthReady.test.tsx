import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setupI18nForTests } from '@/i18n/testUtils';
import { useAuthStore, type AuthStore } from '@/auth/authStore';
import { RequireAuthReady } from './RequireAuthReady';

setupI18nForTests();

function seedAuth(partial: Partial<AuthStore>): void {
  useAuthStore.setState(partial);
}

function renderGate() {
  return render(
    <RequireAuthReady>
      <div data-testid="protected">secret</div>
    </RequireAuthReady>,
  );
}

describe('RequireAuthReady', () => {
  beforeEach(() => {
    seedAuth({ accessToken: null, isRefreshing: false });
  });

  it('renders a loading state and does not mount children before the first token has settled', () => {
    seedAuth({ accessToken: null, isRefreshing: false });
    renderGate();

    expect(screen.queryByTestId('protected')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders a loading state and does not mount children while a refresh is in flight, even with a still-valid token', () => {
    seedAuth({ accessToken: 'stale-but-valid', isRefreshing: true });
    renderGate();

    expect(screen.queryByTestId('protected')).toBeNull();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('mounts children once the token is settled and non-refreshing', () => {
    seedAuth({ accessToken: 'fresh-token', isRefreshing: false });
    renderGate();

    expect(screen.getByTestId('protected')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
