import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Mock useUpdateProfile so we can control mutate/isPending per test.
const mockMutate = vi.fn();
vi.mock('@/api/auth/useUpdateProfile', () => ({
  useUpdateProfile: () => ({ mutate: mockMutate, isPending: false }),
}));

// Mock alertStore so pushAlert calls are captured.
const mockPushAlert = vi.fn();
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (sel: (s: { push: typeof mockPushAlert }) => unknown) =>
    sel({ push: mockPushAlert }),
}));

// Auth store — default unauthenticated; individual tests override this.
let mockIsAuthenticated = false;
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { isAuthenticated: boolean }) => unknown) =>
    selector({ isAuthenticated: mockIsAuthenticated }),
}));

import { LanguageSwitcher } from '../LanguageSwitcher';
import i18n from 'i18next';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  localStorage.clear();
  mockMutate.mockReset();
  mockPushAlert.mockReset();
  mockIsAuthenticated = false;
  // Reset i18n to 'en' between tests.
  i18n.changeLanguage('en');
});

describe('LanguageSwitcher', () => {
  it('renders the English option (full mode)', () => {
    renderWithQuery(<LanguageSwitcher />);
    expect(screen.getByRole('combobox', { name: /preferred language/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'English' })).toBeInTheDocument();
  });

  it('renders compact mode with locale code label', () => {
    renderWithQuery(<LanguageSwitcher compact />);
    const select = screen.getByRole('combobox', { name: /language/i });
    expect(select).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'EN' })).toBeInTheDocument();
  });

  it('writes to localStorage and calls i18n.changeLanguage when changed', async () => {
    const changeLangSpy = vi.spyOn(i18n, 'changeLanguage');
    renderWithQuery(<LanguageSwitcher />);

    // Only one locale in Phase 1 — simulate selecting 'en' (same value, still fires onChange).
    const select = screen.getByRole('combobox', { name: /preferred language/i });
    fireEvent.change(select, { target: { value: 'en' } });

    await waitFor(() => {
      expect(localStorage.getItem('kf_locale')).toBe('en');
    });
    expect(changeLangSpy).toHaveBeenCalledWith('en');

    changeLangSpy.mockRestore();
  });

  it('awaits i18n.changeLanguage before returning — deferred promise ensures serialized execution', async () => {
    // web-11-F2: previous test only verified the spy was called, not ordering.
    // Now: changeLanguage resolves after a microtask; assert it resolves before
    // the mutate call (because mutate is only called after await i18n.changeLanguage).
    let resolveChangeLang!: () => void;
    const deferred = new Promise<typeof i18n.t>((res) => {
      resolveChangeLang = () => res(i18n.t);
    });
    const changeLangSpy = vi.spyOn(i18n, 'changeLanguage').mockReturnValueOnce(deferred);
    mockIsAuthenticated = true;

    renderWithQuery(<LanguageSwitcher />);
    const select = screen.getByRole('combobox', { name: /preferred language/i });
    fireEvent.change(select, { target: { value: 'fr' } });

    // Before changeLanguage resolves, mutate should NOT have been called.
    expect(mockMutate).not.toHaveBeenCalled();

    // Resolve the deferred changeLanguage call.
    resolveChangeLang();
    await waitFor(() => expect(changeLangSpy).toHaveBeenCalledWith('fr'));
    // After resolution, mutate should be invoked with the new locale.
    await waitFor(() =>
      expect(mockMutate).toHaveBeenCalledWith(
        { preferredLanguage: 'fr' },
        expect.objectContaining({ onError: expect.any(Function) }),
      ),
    );

    changeLangSpy.mockRestore();
  });

  // web-11-F1: authenticated profile-update path + error handler was untested.
  describe('authenticated profile persistence (web-11-F1)', () => {
    it('calls updateProfile.mutate with preferredLanguage when authenticated', async () => {
      mockIsAuthenticated = true;
      renderWithQuery(<LanguageSwitcher />);

      const select = screen.getByRole('combobox', { name: /preferred language/i });
      fireEvent.change(select, { target: { value: 'fr' } });

      await waitFor(() =>
        expect(mockMutate).toHaveBeenCalledWith(
          { preferredLanguage: 'fr' },
          expect.objectContaining({ onError: expect.any(Function) }),
        ),
      );
    });

    it('does NOT call updateProfile.mutate when unauthenticated', async () => {
      mockIsAuthenticated = false;
      renderWithQuery(<LanguageSwitcher />);

      const select = screen.getByRole('combobox', { name: /preferred language/i });
      fireEvent.change(select, { target: { value: 'fr' } });

      // Give the async handler a tick to settle.
      await waitFor(() => expect(localStorage.getItem('kf_locale')).toBe('fr'));
      expect(mockMutate).not.toHaveBeenCalled();
    });

    it('pushes an error alert when updateProfile.mutate onError fires', async () => {
      mockIsAuthenticated = true;
      renderWithQuery(<LanguageSwitcher />);

      const select = screen.getByRole('combobox', { name: /preferred language/i });
      fireEvent.change(select, { target: { value: 'fr' } });

      await waitFor(() => expect(mockMutate).toHaveBeenCalled());

      // Invoke the onError callback that was registered.
      const [[, opts]] = mockMutate.mock.calls as [[unknown, { onError: (err: Error) => void }]];
      opts.onError(new Error('Network error'));

      expect(mockPushAlert).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'error' }),
      );
    });
  });
});
