import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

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
vi.mock('@/stores/themeStore', () => ({
  useThemeStore: (sel: (s: { setPref: () => void }) => unknown) =>
    sel({ setPref: () => {} }),
}));
vi.mock('@/components/ui/LanguageSwitcher', () => ({
  LanguageSwitcher: () => (
    <select aria-label="Preferred language"><option value="en">English</option></select>
  ),
}));
vi.mock('@/components/ui/ThemeToggle', () => ({
  ThemeToggle: ({ onChange }: { value: string; onChange: (v: string) => void }) => (
    <button type="button" onClick={() => onChange('dark')}>Toggle theme</button>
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
});
