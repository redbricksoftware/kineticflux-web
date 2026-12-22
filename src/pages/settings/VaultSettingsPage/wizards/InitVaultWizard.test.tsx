import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { InitVaultWizard } from './InitVaultWizard';

function renderWiz(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: '/', element: <InitVaultWizard open orgId="org-A" onClose={onClose} /> },
  ]);
  return render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('InitVaultWizard', () => {
  it('walks through steps and shows OneTimeSecretsDisplay when generatedToken returns', async () => {
    renderWiz();
    // Step 1 → 2
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    // Step 2: keep default (platform-generated) → continue
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    // Step 3: leave recovery off → continue
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    // Step 4: confirm
    await userEvent.click(screen.getByRole('button', { name: /wizard\.init\.cta\.initialize|^initialize$/i }));
    // Should land on the strict-ceremony step (mock returns generatedToken)
    await waitFor(() => expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument());
  });

  it('disables Continue on step 2 when supplying own token below entropy', async () => {
    renderWiz();
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    await userEvent.click(screen.getByLabelText(/wizard\.init\.step2\.useSupplied|supply my own token/i));
    const tokenInput = screen.getByLabelText(/wizard\.init\.step2\.tokenLabel|organization vault token/i);
    await userEvent.type(tokenInput, 'short');
    expect(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!).toBeDisabled();
  });

  // Same latent bug as AddRecoverySharesWizard (web-XX-F1): RecoveryShareConfigForm
  // never lifted validity to the parent, so step 3's Continue was ungated on an
  // invalid (threshold > totalShares) recovery config.
  it('disables Continue on step 3 when recovery is enabled with an invalid config', async () => {
    renderWiz();
    // Step 1 → 2
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    // Step 2: keep default (platform-generated) → continue
    await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
    // Step 3: enable recovery, then break the config. (Catalyst's Checkbox is
    // a headlessui span[role=checkbox] with no accessible-name association to
    // its wrapping <label> text, so match by role alone — it's the only
    // checkbox on this step.)
    await userEvent.click(screen.getByRole('checkbox'));
    const thresholdInput = screen.getByLabelText(/threshold/i);
    await userEvent.clear(thresholdInput);
    await userEvent.type(thresholdInput, '9'); // > default totalShares (5)

    expect(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!).toBeDisabled();

    await userEvent.clear(thresholdInput);
    await userEvent.type(thresholdInput, '2');
    expect(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!).toBeEnabled();
  });

  // svc tells the token once: with the wizard gone, nobody has it (web-060-02).
  it('cannot be closed while the vault is being made', async () => {
    let answer!: () => void;
    server.use(
      http.post('/organizations/:orgId/vault/initialize', async () => {
        await new Promise<void>((r) => (answer = r));
        return HttpResponse.json({ orgVaultId: 'v', status: 'ACTIVE', kekVersion: 1, sharesGenerated: 0, generatedToken: 'THE-TOKEN' }, { status: 201 });
      }),
    );
    const onClose = vi.fn();
    renderWiz(onClose);
    for (let i = 0; i < 3; i++) await userEvent.click(screen.getAllByRole('button', { name: /continue/i })[0]!);
    await userEvent.click(screen.getByRole('button', { name: /^initialize$/i }));
    await waitFor(() => expect(answer).toBeDefined());
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /back/i })).toBeDisabled();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    answer();
    expect(await screen.findByText('THE-TOKEN')).toBeInTheDocument();
  });
});
