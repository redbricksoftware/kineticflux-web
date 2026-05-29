/**
 * Tests for the empty-orgId guard on SecretsPage.
 *
 * Audit ref: web-pages-app.md HIGH (SecretsPage empty-orgId silent-fail)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SecretsPage } from '../SecretsPage';

// ---- Stub useActiveOrgId so we can control it per test ----
const mockUseActiveOrgId = vi.fn();
vi.mock('@/auth/useActiveOrgId', () => ({
  useActiveOrgId: () => mockUseActiveOrgId() as string | null,
}));

// ---- Stub the secret-refs data-access layer ----
const mockListSecretRefs = vi.fn();
const mockCreateSecretRef = vi.fn();
vi.mock('@/api/secret-refs', () => ({
  listSecretRefs: (...args: unknown[]) => mockListSecretRefs(...args),
  createSecretRef: (...args: unknown[]) => mockCreateSecretRef(...args),
  deleteSecretRef: vi.fn().mockResolvedValue(undefined),
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('SecretsPage — empty-orgId guard', () => {
  beforeEach(() => {
    mockListSecretRefs.mockReset();
    mockCreateSecretRef.mockReset();
    mockListSecretRefs.mockResolvedValue([]);
  });

  it('disables the "New secret" button when orgId is empty (no active org)', async () => {
    mockUseActiveOrgId.mockReturnValue(null);
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /new secret/i })).toBeDisabled();
  });

  it('shows a no-org hint tooltip/title when the button is disabled due to missing org', async () => {
    mockUseActiveOrgId.mockReturnValue(null);
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    const btn = screen.getByRole('button', { name: /new secret/i });
    expect(btn).toBeDisabled();
    // title attribute carries the i18n hint for keyboard/hover users
    expect(btn.getAttribute('title')).toBeTruthy();
  });

  it('does NOT call createSecretRef when orgId is empty (belt-and-suspenders)', async () => {
    mockUseActiveOrgId.mockReturnValue(null);
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    // The button is disabled, so clicking it should be a no-op.
    // Use fireEvent instead of userEvent so we exercise the raw DOM event
    // even on a disabled button (browsers do fire click on disabled btns via JS).
    fireEvent.click(screen.getByRole('button', { name: /new secret/i }));

    expect(mockCreateSecretRef).not.toHaveBeenCalled();
  });

  it('enables the "New secret" button when orgId is set', async () => {
    mockUseActiveOrgId.mockReturnValue('org-abc');
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /new secret/i })).not.toBeDisabled();
  });

  it('opens the Add Secret modal when orgId is set and button is clicked', async () => {
    mockUseActiveOrgId.mockReturnValue('org-abc');
    renderWithClient(<SecretsPage />);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /new secret/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: /new secret/i }));

    // The modal dialog should appear
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).toBeInTheDocument(),
    );
  });
});
