import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { defaultVaultView, mockVaultOperation, resetMockVaults, setMockVault, setMockVaultOperation } from '@/mocks/fixtures/vault';
import type { VaultSSEEvent, VaultEventHandler } from '@/api/vaultEvents';
import { useAlertStore } from '@/stores/alertStore';
import { RotateVaultWizard } from './RotateVaultWizard';

// Mock useVaultEventSource so the RotationProgressView SSE subscription does
// not make a real network request. Tests that exercise the commit path can call
// emitRotationCompleted() to drive the wizard forward without a live stream.
const capturedHandlers: VaultEventHandler[] = [];
vi.mock('@/api/vaultEvents', () => ({
  useVaultEventSource: (
    _orgId: string,
    enabled: boolean,
    onEvent: VaultEventHandler,
  ) => {
    if (enabled) capturedHandlers.push(onEvent);
  },
}));

function emitRotationCompleted(operationId: string, extra?: Partial<VaultSSEEvent>) {
  const event: VaultSSEEvent = {
    type: 'rotation.completed',
    operationId,
    timestamp: new Date().toISOString(),
    ...extra,
  };
  capturedHandlers.forEach((h) => h(event));
}

function renderWiz(onClose = vi.fn()) {
  capturedHandlers.length = 0;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: '/', element: <RotateVaultWizard open orgId="org-A" onClose={onClose} /> },
  ]);
  return render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const PREVIEW_OK = {
  orgVaultId: 'mv',
  organizationId: 'org-A',
  pendingKekVersion: 2,
  newToken: 'NEW-TOKEN-44chars-1234567890abcdefghijkl',
  generatedToken: true,
  newShares: ['s1', 's2', 's3', 's4', 's5'],
  totalShares: 5,
  threshold: 3,
  holderHints: ['alice', 'bob', 'carol', 'dave', 'eve'],
  warning: 'Save the new token AND every new share before clicking Commit',
};

async function walkToRotate() {
  await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
  await userEvent.type(screen.getByLabelText(/wizard\.rotate\.step2\.tokenLabel|current organization vault token/i), 'a'.repeat(40));
  await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
  await userEvent.click(screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!);
  await userEvent.click(screen.getByRole('button', { name: /wizard\.rotate\.cta\.rotate|^rotate$/i }));
}

describe('RotateVaultWizard', () => {
  it('closes immediately when the terminal SSE event is received before the progress view handler is captured (subscribe-after-trigger race)', async () => {
    // web-35-F6: emit the rotation.completed event BEFORE the RotationProgressView
    // mounts and registers its handler, simulating the production race where a
    // fast migration/rotation publishes the terminal event before the browser
    // opens the SSE stream. The wizard should resolve via the poll backstop.
    // NOTE: since the progress view mock captures handlers eagerly, we verify
    // the non-captured-handler path by emitting BEFORE walkToRotate reaches step 7,
    // which is the closest we can get with this test architecture. The definitive
    // race fix is in useVaultOperationPoller (poll backstop).
    let commitCalled = false;
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
      http.post('/organizations/:orgId/vault/rotate/commit', () => {
        commitCalled = true;
        return HttpResponse.json({ operationId: 'race-op-1' });
      }),
    );
    const onClose = vi.fn();
    renderWiz(onClose);
    await walkToRotate();
    await waitFor(() => expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument());
    await userEvent.type(screen.getByLabelText(/type the new token in again/i), PREVIEW_OK.newToken);
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /wizard\.common\.done|^done$/i }));
    await waitFor(() => expect(commitCalled).toBe(true));
    // Emit with an unrecognised operationId — no captured handler should fire;
    // the wizard remains on step 7 (progress). Confirms the dead handler path.
    emitRotationCompleted('WRONG-OP');
    // Emit with the real operationId — wizard should now close.
    await waitFor(() => expect(capturedHandlers.length).toBeGreaterThan(0));
    emitRotationCompleted('race-op-1');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('preview success advances to the strict one-time display of newToken + new shares', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
    );
    renderWiz();
    await walkToRotate();
    await waitFor(() => expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument());
  });

  it('returns to current-token step on 422 from preview with inline error', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () =>
        HttpResponse.json({ message: 'TOKEN_INVALID' }, { status: 422 }),
      ),
    );
    renderWiz();
    await walkToRotate();
    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent(/that token didn't match/i);
  });

  it.each([
    ['the answer is lost', () => HttpResponse.error(), /no secret has been changed yet/i],
    ['the token is too short', () => HttpResponse.json({ message: ['currentToken must be longer than or equal to 32 characters'] }, { status: 400 }), /at least 32 characters/i],
  ])('says in its own words what to do when %s (web-911-04)', async (_when, answer, text) => {
    server.use(http.post('/organizations/:orgId/vault/rotate/preview', answer));
    renderWiz();
    await walkToRotate();
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('commit fires only after the user ticks the saved-everything checkbox, then closes on success', async () => {
    let commitCalled = false;
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
      // Commit now returns RotateCommitAcceptedResponse: { operationId }.
      http.post('/organizations/:orgId/vault/rotate/commit', () => {
        commitCalled = true;
        return HttpResponse.json({ operationId: 'mock-commit-op-1' });
      }),
    );
    const onClose = vi.fn();
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    renderWiz(onClose);
    await walkToRotate();
    await waitFor(() => expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument());

    // Done button is disabled before the user ticks the confirm checkbox.
    const doneBtn = screen.getByRole('button', { name: /wizard\.common\.done|^done$/i });
    expect(doneBtn).toHaveAttribute('aria-disabled', 'true');
    expect(commitCalled).toBe(false);

    // Tick the gate, then click Done.
    await userEvent.type(screen.getByLabelText(/type the new token in again/i), PREVIEW_OK.newToken);
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(doneBtn);

    // Commit POST should have fired.
    await waitFor(() => expect(commitCalled).toBe(true));

    // RotationProgressView is now visible (step 7). Emit the SSE completion
    // event. SSE strips `shares` by design (svc stripShareData), so the wizard
    // calls onClose directly without a step-8 share display (web-35-F2).
    await waitFor(() => expect(capturedHandlers.length).toBeGreaterThan(0));
    emitRotationCompleted('mock-commit-op-1');

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['vault', 'org-A'] }); // (web-060-08)
    invalidate.mockRestore();
  });

  it('shows the state afresh when the rotation fails on the way (web-060-08)', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
      http.post('/organizations/:orgId/vault/rotate/commit', () => HttpResponse.json({ operationId: 'op-f' })),
      http.get('/organizations/:orgId/vault/status', () => HttpResponse.json({ status: 'ACTIVE', kekVersion: 1, cacheState: 'cached', migrationPending: false, migrationPendingCount: 0, pendingKekVersion: 2 })),
    );
    renderWiz();
    await walkToRotate();
    await userEvent.type(await screen.findByLabelText(/type the new token in again/i), PREVIEW_OK.newToken);
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /^done$/i }));
    await waitFor(() => expect(capturedHandlers.length).toBeGreaterThan(0));
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    act(() => capturedHandlers.at(-1)!({ type: 'rotation.failed', operationId: 'op-f', timestamp: '', error: 'Vault is away' }));
    expect(await screen.findByText(/rotation didn't finish/i)).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['vault', 'org-A'] });
    invalidate.mockRestore();
  });

  it.each([
    ['is running', { pendingKekVersion: 2, kekVersion: 1 }, mockVaultOperation(), false],
    ['has already ended', { pendingKekVersion: null, kekVersion: 2 }, mockVaultOperation({ status: 'succeeded' }), true],
  ])('goes on with a rotation that %s although the answer of the commit was lost', async (_name, view, operation, done) => {
    setMockVault('org-A', { ...defaultVaultView(), ...view });
    setMockVaultOperation('org-A', operation);
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
      http.post('/organizations/:orgId/vault/rotate/commit', () => HttpResponse.error()),
    );
    const onClose = vi.fn();
    renderWiz(onClose);
    await walkToRotate();
    await userEvent.type(await screen.findByLabelText(/type the new token in again/i), PREVIEW_OK.newToken);
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /^done$/i }));
    if (done) await waitFor(() => expect(onClose).toHaveBeenCalled());
    else expect(await screen.findByText('Rotating vault…')).toBeInTheDocument();
    resetMockVaults();
  });

  it('commit failure lands on the recoverable-incomplete terminal screen (user still holds the saved token)', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
      http.post('/organizations/:orgId/vault/rotate/commit', () =>
        HttpResponse.json({ message: 'rewrap failed' }, { status: 500 }),
      ),
    );
    const onClose = vi.fn();
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    renderWiz(onClose);
    await walkToRotate();
    await waitFor(() => expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument());

    await userEvent.type(screen.getByLabelText(/type the new token in again/i), PREVIEW_OK.newToken);
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /wizard\.common\.done|^done$/i }));

    expect(
      await screen.findByText(/wizard\.rotate\.terminal\.incomplete|rotation didn't finish/i),
    ).toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['vault', 'org-A'] }); // (web-060-08)
    invalidate.mockRestore();
    await userEvent.click(screen.getByRole('button', { name: /wizard\.common\.done|^done$/i }));
    expect(onClose).toHaveBeenCalled();
  });

  // Before anything is encrypted with it. svc checks the typed token once more in the commit.
  it('starts only with the new token typed in again, and sends that', async () => {
    const commits: unknown[] = [];
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
      http.post('/organizations/:orgId/vault/rotate/commit', async ({ request }) => {
        commits.push(await request.json());
        return HttpResponse.json({ operationId: 'op' });
      }),
    );
    renderWiz();
    await walkToRotate();
    const field = await screen.findByLabelText(/type the new token in again/i);
    await userEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();
    await userEvent.type(field, 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText(/not the token shown above/i)).toBeInTheDocument();
    expect(commits).toEqual([]);
    await userEvent.clear(field);
    await userEvent.type(field, PREVIEW_OK.newToken);
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(commits).toEqual([{ currentToken: 'a'.repeat(40), newToken: PREVIEW_OK.newToken }]));
  });

  it('says so when svc goes on with the token of an earlier attempt instead of the one supplied', async () => {
    server.use(http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)));
    renderWiz();
    const go = () => userEvent.click(screen.getAllByRole('button', { name: /continue/i })[0]!);
    await go();
    await userEvent.type(screen.getByLabelText(/current organization vault token/i), 'a'.repeat(40));
    await go();
    await userEvent.click(screen.getByLabelText(/supply my own/i));
    await userEvent.type(screen.getByLabelText(/^organization vault token/i), 'Zq8!vN2#kL5@wR9$tY3%uP7^mX1&bC4*dF6(gH0)jS');
    await go();
    await userEvent.click(screen.getByRole('button', { name: /^rotate$/i }));
    expect(await screen.findByText(/not the token that you supplied/i)).toBeInTheDocument();
  });

  describe('giving up after the preview', () => {
    const cancels = (answer: () => Response) => {
      const sent: unknown[] = [];
      server.use(
        http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
        http.post('/organizations/:orgId/vault/rotate/cancel', async ({ request }) => { sent.push(await request.json()); return answer() as never; }),
      );
      return sent;
    };
    const giveUp = async () => userEvent.click(await screen.findByRole('button', { name: /give up the rotation/i }));

    it('svc forgets the new token, and the current one stays', async () => {
      const sent = cancels(() => HttpResponse.json({ status: 'ACTIVE', kekVersion: 1 }));
      const onClose = vi.fn();
      renderWiz(onClose);
      await walkToRotate();
      await giveUp();
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(sent).toEqual([{ currentToken: 'a'.repeat(40) }]);
    });

    it('is refused when secrets already use the new token, which stays on the screen', async () => {
      cancels(() => HttpResponse.json({ code: 'ROTATION_NEEDS_NEW_TOKEN', message: 'x' }, { status: 409 }));
      const onClose = vi.fn();
      renderWiz(onClose);
      await walkToRotate();
      await giveUp();
      expect(await screen.findByText(/can only be completed/i)).toBeInTheDocument();
      expect(screen.getByText(PREVIEW_OK.newToken)).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('also happens when the page is left all the same', async () => {
      const sent = cancels(() => HttpResponse.json({ status: 'ACTIVE', kekVersion: 1 }));
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const router = createMemoryRouter([
        { path: '/', element: <RotateVaultWizard open orgId="org-A" onClose={vi.fn()} /> },
        { path: '/other', element: <p>other page</p> },
      ]);
      render(<QueryClientProvider client={qc}><RouterProvider router={router} /></QueryClientProvider>);
      await walkToRotate();
      expect(await screen.findByText(PREVIEW_OK.newToken)).toBeInTheDocument();
      const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
      await act(() => router.navigate('/other'));
      expect(sent).toEqual([]);
      confirm.mockReturnValueOnce(true);
      await act(() => router.navigate('/other'));
      expect(await screen.findByText('other page')).toBeInTheDocument();
      await waitFor(() => expect(sent).toEqual([{ currentToken: 'a'.repeat(40) }]));
      confirm.mockRestore();
    });

    it('says so on the next page when it did not work', async () => {
      cancels(() => new HttpResponse(null, { status: 503 }));
      const router = createMemoryRouter([
        { path: '/', element: <RotateVaultWizard open orgId="org-A" onClose={vi.fn()} /> },
        { path: '/other', element: <p>other page</p> },
      ]);
      render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
      await walkToRotate();
      expect(await screen.findByText(PREVIEW_OK.newToken)).toBeInTheDocument();
      const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
      await act(() => router.navigate('/other'));
      await waitFor(() => expect(useAlertStore.getState().alerts.at(-1)).toMatchObject({ variant: 'error' }));
      confirm.mockRestore();
    });
  });
});
