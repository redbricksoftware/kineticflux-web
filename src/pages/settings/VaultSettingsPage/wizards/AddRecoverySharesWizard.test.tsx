import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AddRecoverySharesWizard } from './AddRecoverySharesWizard';

// Wrapped in a data router: step 5 mounts OneTimeSecretsDisplay, which calls
// useBlocker (react-router) and throws outside a data router context.
function renderWiz(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: '/', element: <AddRecoverySharesWizard open orgId="org-A" onClose={onClose} /> },
  ]);
  return render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

async function walkToConfirmStep() {
  await userEvent.type(screen.getByLabelText(/organization token/i), 'a'.repeat(40));
  await userEvent.click(screen.getByRole('button', { name: /continue/i }));
  await userEvent.click(screen.getByRole('button', { name: /continue/i }));
}

describe('AddRecoverySharesWizard', () => {
  // WEB-XUX-011: wizard.recoveryShares.cta.confirm and
  // wizard.recoveryShares.step3.body were missing from every locale, so the
  // final (irreversible) step's primary button and body rendered the raw
  // dotted i18n key instead of translated copy.
  it('renders translated copy (not raw i18n keys) on the confirmation step', async () => {
    renderWiz();
    await walkToConfirmStep();

    expect(screen.queryByText('wizard.recoveryShares.cta.confirm')).not.toBeInTheDocument();
    expect(screen.queryByText('wizard.recoveryShares.step3.body')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Replace shares' })).toBeInTheDocument();
    expect(
      screen.getByText(/This will replace ALL existing recovery shares with a new 3-of-5 set/),
    ).toBeInTheDocument();
  });

  // F1: step-2 Continue must never be enabled for an invalid (threshold >
  // totalShares) config — submitting one degrades to a generic error banner
  // instead of a specific message on this irreversible op.
  it('keeps step-2 Continue disabled while the share config is invalid (threshold > totalShares)', async () => {
    renderWiz();
    await userEvent.type(screen.getByLabelText(/organization token/i), 'a'.repeat(40));
    await userEvent.click(screen.getByRole('button', { name: /continue/i }));

    const thresholdInput = screen.getByLabelText(/threshold/i);
    await userEvent.clear(thresholdInput);
    await userEvent.type(thresholdInput, '9'); // > default totalShares (5)

    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled();
  });

  it('enables step-2 Continue once the share config is valid', async () => {
    renderWiz();
    await userEvent.type(screen.getByLabelText(/organization token/i), 'a'.repeat(40));
    await userEvent.click(screen.getByRole('button', { name: /continue/i }));

    // Default config (3-of-5) is already valid.
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();

    // Sanity: an invalid edit disables it, and correcting it re-enables it.
    const thresholdInput = screen.getByLabelText(/threshold/i);
    await userEvent.clear(thresholdInput);
    await userEvent.type(thresholdInput, '9');
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled();
    await userEvent.clear(thresholdInput);
    await userEvent.type(thresholdInput, '2');
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();
  });

  // F2(e): step-1 Continue gate on MIN_ORG_TOKEN_LENGTH.
  it('keeps step-1 Continue disabled until the org token reaches the minimum length', async () => {
    renderWiz();
    const tokenInput = screen.getByLabelText(/organization token/i);
    const continueBtn = screen.getByRole('button', { name: /continue/i });
    expect(continueBtn).toBeDisabled();

    await userEvent.type(tokenInput, 'a'.repeat(31));
    expect(continueBtn).toBeDisabled();

    await userEvent.type(tokenInput, 'a'); // 32nd char
    expect(continueBtn).toBeEnabled();
  });

  // F2(a): 403 → canary-mismatch, back to step 1.
  it('maps a 403 response to the canary-mismatch error and returns to step 1', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/recovery-shares', () =>
        HttpResponse.json({ message: 'bad token' }, { status: 403 }),
      ),
    );
    renderWiz();
    await walkToConfirmStep();
    await userEvent.click(screen.getByRole('button', { name: /replace shares/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/didn't match/i);
    // Back on step 1 — the token input is visible again.
    expect(screen.getByLabelText(/organization token/i)).toBeInTheDocument();
  });

  // F2(b): 409 → conflict, back to step 1.
  it('maps a 409 response to the conflict error and returns to step 1', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/recovery-shares', () =>
        HttpResponse.json({ message: 'conflict' }, { status: 409 }),
      ),
    );
    renderWiz();
    await walkToConfirmStep();
    await userEvent.click(screen.getByRole('button', { name: /replace shares/i }));

    await waitFor(() =>
      expect(screen.getByText(/rotation is currently in progress|rotation is in progress/i)).toBeInTheDocument(),
    );
    expect(screen.getByLabelText(/organization token/i)).toBeInTheDocument();
  });

  // F2(c): any other failure → generic error banner on step 3 (retryable).
  it('says on step 3 that the earlier shares may be void when no answer came (web-911-04)', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/recovery-shares', () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    );
    renderWiz();
    await walkToConfirmStep();
    await userEvent.click(screen.getByRole('button', { name: /replace shares/i }));

    expect(await screen.findByText(/earlier shares may already be void/i)).toBeInTheDocument();
    // Still on step 3 — Replace shares is visible again so the user can retry.
    expect(screen.getByRole('button', { name: /replace shares/i })).toBeInTheDocument();
  });

  // F2(d): success hands off to OneTimeSecretsDisplay with the returned shares.
  it('hands off to OneTimeSecretsDisplay with the returned shares on success', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/recovery-shares', () =>
        HttpResponse.json({ shares: ['SHR-1', 'SHR-2', 'SHR-3', 'SHR-4', 'SHR-5'], threshold: 3, totalShares: 5 }),
      ),
    );
    renderWiz();
    await walkToConfirmStep();
    await userEvent.click(screen.getByRole('button', { name: /replace shares/i }));

    await waitFor(() => expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument());
    expect(screen.getByText(/SHR-1/)).toBeInTheDocument();
  });

  // F2(f): close() must stay blocked while steps 4 (in-flight) / 5 (secrets shown) are active.
  it('blocks close while the mutation is in flight (step 4)', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/recovery-shares', async () => {
        await delay('infinite');
        return HttpResponse.json({ shares: [], threshold: 3, totalShares: 5 });
      }),
    );
    const onClose = vi.fn();
    renderWiz(onClose);
    await walkToConfirmStep();
    await userEvent.click(screen.getByRole('button', { name: /replace shares/i }));

    await waitFor(() => expect(screen.getByText(/don't close/i)).toBeInTheDocument());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  // F4: an empty/absent shares array must never strand the user on the
  // dead-end OneTimeSecretsDisplay step (it renders null with no Done button,
  // and close() is unconditionally blocked on step 5).
  it('does not strand the user on step 5 when the mutation resolves with no shares', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/recovery-shares', () =>
        HttpResponse.json({ shares: [], threshold: 3, totalShares: 5 }),
      ),
    );
    const onClose = vi.fn();
    renderWiz(onClose);
    await walkToConfirmStep();
    await userEvent.click(screen.getByRole('button', { name: /replace shares/i }));

    await waitFor(() => expect(screen.getByText(/something went wrong/i)).toBeInTheDocument());
    expect(screen.queryByTestId('one-time-secrets-display')).not.toBeInTheDocument();
    // The user must be able to leave — close() is not blocked from this step.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
