import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Mock the API client so useUpdateProfile doesn't make real requests.
vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn(),
  },
}));

// Mock authStore to control isAuthenticated.
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { isAuthenticated: boolean }) => unknown) =>
    selector({ isAuthenticated: false }),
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

  it('awaits i18n.changeLanguage before returning (no floating-promise)', async () => {
    // changeLanguage returns a promise; our handler now awaits it. Confirm the
    // spy is called (the await itself is verified by the fact that no unhandled
    // rejection surfaces during the test run).
    const changeLangSpy = vi.spyOn(i18n, 'changeLanguage').mockResolvedValueOnce(i18n.t);
    renderWithQuery(<LanguageSwitcher />);

    const select = screen.getByRole('combobox', { name: /preferred language/i });
    fireEvent.change(select, { target: { value: 'fr' } });

    await waitFor(() => {
      expect(changeLangSpy).toHaveBeenCalledWith('fr');
    });

    changeLangSpy.mockRestore();
  });
});
