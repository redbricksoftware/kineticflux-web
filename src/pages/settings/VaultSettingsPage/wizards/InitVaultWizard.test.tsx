import { afterEach, describe, it, expect, vi } from 'vitest';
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
    // Step 3: enable recovery, then break the config.
    await userEvent.click(screen.getByRole('checkbox', { name: /recovery shares/i }));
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

  describe('when the answer is lost (web-910-02)', () => {
    const TOKEN = 'THE-TOKEN';
    const made = { orgVaultId: 'v', status: 'ACTIVE', kekVersion: 1, sharesGenerated: 0, generatedToken: TOKEN };
    const confirm = vi.spyOn(window, 'confirm');
    afterEach(() => confirm.mockReset());

    async function initialize(answers: (() => Response)[]) {
      const sent: { key: string | null; body: unknown }[] = [];
      const verified: unknown[] = [];
      server.use(
        http.post('/organizations/:orgId/vault/initialize', async ({ request }) => {
          sent.push({ key: request.headers.get('Idempotency-Key'), body: await request.json() });
          return answers[sent.length - 1]!() as never;
        }),
        http.post('/organizations/:orgId/vault/verify-token', async ({ request }) => { verified.push(await request.json()); return HttpResponse.json({ valid: true }); }),
      );
      const onClose = vi.fn();
      renderWiz(onClose);
      const go = async () => userEvent.click(screen.getByRole('button', { name: /continue/i }));
      await go();
      await go();
      await userEvent.click(screen.getByRole('checkbox', { name: /recovery shares/i }));
      await go();
      await userEvent.click(screen.getByRole('button', { name: /^initialize$/i }));
      return { sent, verified, onClose };
    }

    it('the same request is sent again with the same key, and only the last shares are shown', async () => {
      const { sent, verified, onClose } = await initialize([
        () => HttpResponse.error(),
        () => new HttpResponse(null, { status: 504 }),
        () => HttpResponse.json({ ...made, recoveryShares: ['new-1', 'new-2', 'new-3', 'new-4', 'new-5'] }, { status: 201 }),
      ]);
      expect(await screen.findByRole('alert')).toHaveTextContent(/within ten minutes/i);
      expect(screen.queryByRole('button', { name: /back/i })).not.toBeInTheDocument(); // another request would not do
      expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
      confirm.mockReturnValueOnce(false);
      await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
      expect(onClose).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: /send again/i }));
      await waitFor(() => expect(sent).toHaveLength(2));
      await userEvent.click(await screen.findByRole('button', { name: /send again/i }));

      expect(await screen.findByText(TOKEN)).toBeInTheDocument();
      expect(screen.getByText(/new-5/)).toBeInTheDocument();
      expect(screen.getByText(/only the shares shown here/i)).toBeInTheDocument();
      expect(sent[0]!.key).toMatch(/^[\w-]{43}$/);
      expect(sent[1]).toEqual(sent[0]);
      expect(sent[2]).toEqual(sent[0]);

      // Shown to svc once it is saved: then svc no longer keeps it.
      await userEvent.type(screen.getByLabelText(/type the new token in again/i), TOKEN);
      await userEvent.click(screen.getByRole('checkbox', { name: /have saved/i }));
      await userEvent.click(screen.getByRole('button', { name: 'Done' }));
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(verified).toEqual([{ orgToken: TOKEN }]);
    });

    it('says why the token cannot be given again', async () => {
      await initialize([() => HttpResponse.error(), () => HttpResponse.json({ message: 'exists' }, { status: 409 })]);
      await userEvent.click(await screen.findByRole('button', { name: /send again/i }));
      expect(await screen.findByText(/cannot be shown again/i)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /send again/i })).not.toBeInTheDocument();
    });

    it('a vault that existed before is still named as such, and the next request has another key', async () => {
      const { sent } = await initialize([() => HttpResponse.json({ message: 'exists' }, { status: 409 }), () => HttpResponse.json(made, { status: 201 })]);
      expect(await screen.findByText(/already initialized/i)).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /^initialize$/i }));
      expect(await screen.findByText(TOKEN)).toBeInTheDocument();
      expect(screen.queryByText(/only the shares shown here/i)).not.toBeInTheDocument();
      expect(sent[1]!.key).not.toBe(sent[0]!.key);
    });
  });
});
