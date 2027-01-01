import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeAxiosError } from '@/test/makeAxiosError';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/auth/authStore';
import { signMockAccessToken } from '@/mocks/fixtures/jwt';

/**
 * ProfilePage render-sync tests.
 *
 * Guards the PATTERN-RENDERSYNC sentinel that starts `undefined`. If the
 * sentinel were seeded with the current prop value instead, the first sync
 * would be skipped on cache-hit / mount-with-data, leaving inputs blank.
 */

vi.mock('@/api/auth/useProfile', () => ({ useProfile: vi.fn() }));
vi.mock('@/api/auth/useUpdateProfile', () => ({
  useUpdateProfile: vi.fn(),
}));
vi.mock('@/api/auth/useChangePassword', () => ({
  useChangePassword: vi.fn(),
}));
const mockThemeState = { pref: 'light' as 'light' | 'dark' | 'system', setPref: vi.fn() };
vi.mock('@/stores/themeStore', () => ({
  useThemeStore: (sel: (s: typeof mockThemeState) => unknown) => sel(mockThemeState),
}));
vi.mock('@/components/ui/LanguageSwitcher', () => ({
  LanguageSwitcher: () => (
    <select aria-label="Preferred language"><option value="en">English</option></select>
  ),
}));
vi.mock('@/components/ui/ThemeToggle', () => ({
  ThemeToggle: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <button type="button" data-theme-value={value} onClick={() => onChange('dark')}>Toggle theme</button>
  ),
}));

// Top-level awaits run after vi.mock hoisting, so the mocked modules are safe
// to import here.
const profileApiMod = await import('@/api/auth/useProfile');
const updateApiMod = await import('@/api/auth/useUpdateProfile');
const changeApiMod = await import('@/api/auth/useChangePassword');
const { ProfilePage } = await import('./ProfilePage');

const mocks = {
  useProfile: vi.mocked(profileApiMod.useProfile),
  useUpdateProfile: vi.mocked(updateApiMod.useUpdateProfile),
  useChangePassword: vi.mocked(changeApiMod.useChangePassword),
};

const PROFILE_DATA = {
  user: {
    userId: 'u1',
    emailOrUserName: 'alice@example.com',
    name: 'Alice Nguyen',
    preferredLanguage: 'en',
    preferredTheme: 'dark',
    isAccountActive: true,
  },
  memberships: [],
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ProfilePage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  // Partial stubs — cast at the call site, not on the mock handle.
  mocks.useUpdateProfile.mockReturnValue(
    { mutateAsync: vi.fn(), isPending: false } as never,
  );
  mocks.useChangePassword.mockReturnValue(
    { mutateAsync: vi.fn(), isPending: false } as never,
  );
});

describe('ProfilePage render-sync', () => {
  it('populates the name input on first mount when profile data is already present (cache-hit)', () => {
    // Cache-hit scenario: useProfile returns data immediately on the first render.
    mocks.useProfile.mockReturnValue({ data: PROFILE_DATA } as never);
    renderPage();

    // The name field must be populated immediately — not blank — because the
    // render-time sentinel (starting undefined) picks up the data on the first
    // render. A sentinel seeded with the current value would skip this sync.
    const nameInput = screen.getByLabelText(/profile\.field\.name|^name$/i) as HTMLInputElement;
    expect(nameInput.value).toBe('Alice Nguyen');
  });

  it('leaves name blank while profile data has not yet loaded', () => {
    mocks.useProfile.mockReturnValue({ data: undefined } as never);
    renderPage();

    const nameInput = screen.getByLabelText(/profile\.field\.name|^name$/i) as HTMLInputElement;
    expect(nameInput.value).toBe('');
  });

  it('reflects the live theme store value rather than a stale profile form value', () => {
    mockThemeState.pref = 'dark';
    mocks.useProfile.mockReturnValue({
      data: { ...PROFILE_DATA, user: { ...PROFILE_DATA.user, preferredTheme: 'light' } },
    } as never);
    const { rerender } = renderPage();

    const toggle = screen.getByRole('button', { name: /toggle theme/i });
    expect(toggle).toHaveAttribute('data-theme-value', 'dark');

    mockThemeState.pref = 'light';
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={qc}>
        <ProfilePage />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('button', { name: /toggle theme/i })).toHaveAttribute('data-theme-value', 'light');
  });
});

// WEB-TEST-012: the change-password form was mocked but never actually
// exercised anywhere — no test drove a real submit through the mismatch /
// too-short / too-weak validation gates or the success/error paths.
describe('ProfilePage change password', () => {
  // A random-looking 16-char mixed passphrase; zxcvbn scores this >= 3.
  const STRONG_PASSWORD = 'Tqm7!v9Lp$4Zx2Rw';
  // Long enough to pass the length gate but a repeated character, so
  // zxcvbn scores it 0 — exercises the "too weak" branch distinctly from
  // "too short".
  const WEAK_BUT_LONG_PASSWORD = 'aaaaaaaaaaaaaaaaaaaa';

  async function fillPasswordForm(current: string, next: string, confirm: string) {
    await userEvent.type(screen.getByLabelText(/password\.field\.current|current password/i), current);
    await userEvent.type(screen.getByLabelText(/password\.field\.new|^new password$/i), next);
    await userEvent.type(screen.getByLabelText(/password\.field\.confirm|confirm/i), confirm);
  }

  beforeEach(() => {
    mocks.useProfile.mockReturnValue({ data: PROFILE_DATA } as never);
    useAlertStore.setState({ alerts: [] });
    useAuthStore.getState().reset();
  });

  it('shows a mismatch error and does not call changePassword when new/confirm differ', async () => {
    const mutateAsync = vi.fn();
    mocks.useChangePassword.mockReturnValue({ mutateAsync, isPending: false } as never);
    renderPage();

    await fillPasswordForm('old-password-1', STRONG_PASSWORD, `${STRONG_PASSWORD}x`);
    await userEvent.click(screen.getByRole('button', { name: /password\.actions\.change|^change password$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent("Passwords don't match");
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('shows a too-short error for a new password under the minimum length', async () => {
    const mutateAsync = vi.fn();
    mocks.useChangePassword.mockReturnValue({ mutateAsync, isPending: false } as never);
    renderPage();

    await fillPasswordForm('old-password-1', 'short1!', 'short1!');
    await userEvent.click(screen.getByRole('button', { name: /password\.actions\.change|^change password$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Password must be at least 12 characters');
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('shows a too-weak error for a long but low-entropy new password', async () => {
    const mutateAsync = vi.fn();
    mocks.useChangePassword.mockReturnValue({ mutateAsync, isPending: false } as never);
    renderPage();

    await fillPasswordForm('old-password-1', WEAK_BUT_LONG_PASSWORD, WEAK_BUT_LONG_PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: /password\.actions\.change|^change password$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('too easy to guess');
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('calls changePassword with the entered values, applies the new session, resets the form, and shows a success toast', async () => {
    // PL-1 (Task 9): the endpoint now returns { accessToken, user } (mirroring
    // login/refresh) instead of a bare 204, and ProfilePage must adopt it via
    // applySession — otherwise the next authenticated request 401s against
    // the now-invalidated old token.
    const newAccessToken = await signMockAccessToken('u1', 'alice@example.com');
    const newUser = {
      userId: 'u1',
      emailOrUserName: 'alice@example.com',
      name: 'Alice Nguyen',
      preferredLanguage: 'en',
      preferredTheme: 'dark',
      mustChangePassword: false,
    };
    const mutateAsync = vi.fn().mockResolvedValue({ accessToken: newAccessToken, user: newUser });
    mocks.useChangePassword.mockReturnValue({ mutateAsync, isPending: false } as never);
    renderPage();

    await fillPasswordForm('old-password-1', STRONG_PASSWORD, STRONG_PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: /password\.actions\.change|^change password$/i }));

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        oldPassword: 'old-password-1',
        newPassword: STRONG_PASSWORD,
      }),
    );
    await waitFor(() =>
      expect(useAlertStore.getState().alerts.some((a) => a.title === 'Password changed')).toBe(true),
    );

    // The store must reflect the fresh session from the response, not the
    // pre-change one.
    expect(useAuthStore.getState().accessToken).toBe(newAccessToken);
    expect(useAuthStore.getState().user?.mustChangePassword).toBe(false);

    const currentInput = screen.getByLabelText(/password\.field\.current|current password/i) as HTMLInputElement;
    expect(currentInput.value).toBe('');
  });

  it('says that the current password is wrong, which is what the 401 of this route means', async () => {
    const mutateAsync = vi.fn().mockRejectedValue(makeAxiosError(401, {}));
    mocks.useChangePassword.mockReturnValue({ mutateAsync, isPending: false } as never);
    renderPage();
    await fillPasswordForm('old-password-1', STRONG_PASSWORD, STRONG_PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: /^change password$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Current password is incorrect');
  });

  it('surfaces the server-provided message when changePassword rejects with a 400', async () => {
    const rejection = Object.assign(new Error('bad request'), {
      isAxiosError: true,
      response: { status: 400, data: { message: 'Current password is incorrect' } },
    });
    const mutateAsync = vi.fn().mockRejectedValue(rejection);
    mocks.useChangePassword.mockReturnValue({ mutateAsync, isPending: false } as never);
    renderPage();

    await fillPasswordForm('wrong-old-password', STRONG_PASSWORD, STRONG_PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: /password\.actions\.change|^change password$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Current password is incorrect');
  });

  it('disables the Change password button until all password fields are filled', async () => {
    mocks.useChangePassword.mockReturnValue({ mutateAsync: vi.fn(), isPending: false } as never);
    renderPage();

    const submit = screen.getByRole('button', { name: /password\.actions\.change|^change password$/i });
    expect(submit).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/password\.field\.current|current password/i), 'old');
    expect(submit).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/password\.field\.new|^new password$/i), 'new');
    expect(submit).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/password\.field\.confirm|confirm/i), 'new');
    expect(submit).toBeEnabled();
  });
});
