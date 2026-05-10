import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RotateVaultWizard } from './RotateVaultWizard';

function renderWiz(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RotateVaultWizard open orgId="org-A" onClose={onClose} />
    </QueryClientProvider>,
  );
}

describe('RotateVaultWizard', () => {
  it('walks through current → new → confirm → spinner → strict display', async () => {
    server.use(http.post('/organizations/:orgId/vault/rotate', () =>
      HttpResponse.json({ orgVaultId: 'mv', kekVersion: 2, rotatedAt: '2026-05-10T00:00:00Z', generatedToken: 'NEW-TOKEN-44chars' })));
    renderWiz();
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.type(screen.getByLabelText(/wizard\.rotate\.step2\.tokenLabel|current organization vault token/i), 'a'.repeat(40));
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.click(screen.getByRole('button', { name: /wizard\.rotate\.cta\.rotate|^rotate$/i }));
    await waitFor(() => expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument());
  });

  it('returns to current-token step on 422 with inline error', async () => {
    server.use(http.post('/organizations/:orgId/vault/rotate', () =>
      HttpResponse.json({ message: 'Invalid' }, { status: 422 })));
    renderWiz();
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.type(screen.getByLabelText(/wizard\.rotate\.step2\.tokenLabel|current organization vault token/i), 'a'.repeat(40));
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.click(screen.getByRole('button', { name: /wizard\.rotate\.cta\.rotate|^rotate$/i }));
    expect(await screen.findByText(/wizard\.common\.errors\.canaryMismatch|that token didn't match/i)).toBeInTheDocument();
  });

  it('advances to terminal incomplete screen on 500 ROTATION_INCOMPLETE', async () => {
    server.use(http.post('/organizations/:orgId/vault/rotate', () =>
      HttpResponse.json({ code: 'ROTATION_INCOMPLETE' }, { status: 500 })));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onClose = vi.fn();
    render(
      <QueryClientProvider client={qc}>
        <RotateVaultWizard open orgId="org-A" onClose={onClose} />
      </QueryClientProvider>,
    );
    // Walk: step1 → step2 (type token) → step3 → step4 (confirm) → submit
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.type(screen.getByLabelText(/wizard\.rotate\.step2\.tokenLabel|current organization vault token/i), 'a'.repeat(40));
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.click(screen.getByRole('button', { name: /wizard\.rotate\.cta\.rotate|^rotate$/i }));
    // The terminal screen renders 'wizard.rotate.terminal.incomplete' copy.
    expect(await screen.findByText(/wizard\.rotate\.terminal\.incomplete|rotation didn't finish/i)).toBeInTheDocument();
    // And a Done button that closes the wizard.
    await userEvent.click(screen.getByRole('button', { name: /wizard\.common\.done|^done$/i }));
    expect(onClose).toHaveBeenCalled();
  });
});
