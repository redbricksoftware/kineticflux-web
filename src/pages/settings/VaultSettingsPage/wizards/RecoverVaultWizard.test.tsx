import { afterEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { RecoverVaultWizard } from './RecoverVaultWizard';

function renderWiz(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: '/', element: <RecoverVaultWizard open orgId="org-A" minShares={2} maxShares={5} onClose={onClose} /> },
  ]);
  return {
    onClose,
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}

describe('RecoverVaultWizard', () => {
  it('always shows OneTimeSecretsDisplay after success', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/recover', () =>
        HttpResponse.json({
          orgVaultId: 'ov-1',
          status: 'ACTIVE',
          kekVersion: 1,
          generatedToken: 'mock-recovered-token-44charssssssssssssssss',
        }),
      ),
    );
    renderWiz();

    // step 1 → 2
    await userEvent.click(
      screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!,
    );

    // fill minShares (2) text inputs on step 2
    const inputs = screen.getAllByRole('textbox');
    await userEvent.type(inputs[0]!, 'SHARE-ONE');
    await userEvent.type(inputs[1]!, 'SHARE-TWO');

    // step 2 → 3
    await userEvent.click(
      screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!,
    );

    // step 3 → 4 (generated mode — no extra input needed)
    await userEvent.click(
      screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!,
    );

    // step 4 → submit
    await userEvent.click(
      screen.getByRole('button', { name: /wizard\.recover\.cta|^recover$/i }),
    );

    await waitFor(() =>
      expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument(),
    );
  });

  // svc answers 422 only when the shares do not open the vault.
  it.each([
    ['an outage', () => HttpResponse.error(), /no answer came/i],
    ['a server error', () => new HttpResponse(null, { status: 500 }), /no answer came/i],
    ['a running rotation', () => HttpResponse.json({ message: 'ROTATION_IN_PROGRESS' }, { status: 409 }), /a rotation is currently in progress/i],
    ['too many attempts', () => HttpResponse.json({ message: 'ThrottlerException: Too Many Requests' }, { status: 429 }), /^too many attempts with a vault token\. wait a while/i],
    ['a rotation that these shares cannot complete', () => HttpResponse.json({ code: 'ROTATION_NEEDS_CURRENT_TOKEN', message: 'raw English' }, { status: 409 }), /^an unfinished rotation can only be completed with the token or the shares that were in use when it began\.$/i],
    ['a request of the wrong form', () => HttpResponse.json({ message: ['shares must contain at least 2 elements'] }, { status: 400 }), /^that request couldn't be completed\.$/i],
  ])('does not blame the shares for %s, and lets the person try again with them', async (_name, answer, says) => {
    const bodies: unknown[] = [];
    server.use(
      http.post('/organizations/:orgId/vault/recover', async ({ request }) => {
        bodies.push(await request.json());
        return answer();
      }),
    );
    renderWiz();
    const go = () => userEvent.click(screen.getAllByRole('button', { name: /continue/i })[0]!);
    await go();
    await userEvent.type(screen.getAllByRole('textbox')[0]!, 'ONE');
    await userEvent.type(screen.getAllByRole('textbox')[1]!, 'TWO');
    await go();
    await go();
    await userEvent.click(screen.getByRole('button', { name: /^recover$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(says);
    expect(screen.queryByText(/shares do not/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^(recover|send again)$/i }));
    await waitFor(() => expect(bodies).toEqual([{ shares: ['ONE', 'TWO'] }, { shares: ['ONE', 'TWO'] }]));
  });

  it.each([
    ['too long', ['newToken must be shorter than or equal to 512 characters']],
    ['too weak', 'orgToken must be longer than or equal to 32 characters'],
  ])('says in its own words that the new token is %s (web-919-03)', async (_name, message) => {
    server.use(http.post('/organizations/:orgId/vault/recover', () => HttpResponse.json({ message }, { status: 400 })));
    renderWiz();
    const go = () => userEvent.click(screen.getAllByRole('button', { name: /continue/i })[0]!);
    await go();
    await userEvent.type(screen.getAllByRole('textbox')[0]!, 'ONE');
    await userEvent.type(screen.getAllByRole('textbox')[1]!, 'TWO');
    await go();
    await userEvent.click(screen.getAllByRole('radio')[1]!);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'kT9#vQ2!mZ7@xL4$wR8%pN3^bH6&cJ5*' } });
    await waitFor(() => expect(screen.getAllByRole('button', { name: /continue/i })[0]).toBeEnabled(), { timeout: 5000 });
    await go();
    await userEvent.click(screen.getByRole('button', { name: /^recover$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^The new token was not accepted\. It needs 32 to 512 characters and must be hard to guess\.$/);
  });

  it('returns to step 2 with inline error on 422', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/recover', () =>
        HttpResponse.json({ message: 'Invalid shares' }, { status: 422 }),
      ),
    );
    renderWiz();

    // step 1 → 2
    await userEvent.click(
      screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!,
    );

    // fill shares
    const inputs = screen.getAllByRole('textbox');
    await userEvent.type(inputs[0]!, 'BAD-ONE');
    await userEvent.type(inputs[1]!, 'BAD-TWO');

    // step 2 → 3
    await userEvent.click(
      screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!,
    );

    // step 3 → 4
    await userEvent.click(
      screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!,
    );

    // submit
    await userEvent.click(
      screen.getByRole('button', { name: /wizard\.recover\.cta|^recover$/i }),
    );

    // should land back on step 2 with an error message
    expect(await screen.findByRole('alert')).toHaveTextContent(/these shares do not open the vault/i);

    // share inputs should be visible again (step 2 rendered)
    expect(screen.getAllByRole('textbox').length).toBeGreaterThanOrEqual(2);
  });

  it('renders one share input per minShares at step 2 (recovery config drives input count)', async () => {
    // minShares/maxShares are now sourced from GET /vault/status
    // (recoveryThreshold/recoveryTotalShares); this locks that a non-default
    // threshold actually drives the number of share inputs shown.
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createMemoryRouter([
      {
        path: '/',
        element: <RecoverVaultWizard open orgId="org-A" minShares={3} maxShares={5} onClose={vi.fn()} />,
      },
    ]);
    render(
      <QueryClientProvider client={qc}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    // step 1 → 2
    await userEvent.click(
      screen.getAllByRole('button', { name: /wizard\.common\.continue|continue/i })[0]!,
    );

    // minShares = 3 ⇒ exactly three empty share inputs render initially
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
  });

  describe('the new token is typed in again before the wizard ends', () => {
    const TOKEN = 'NEW-TOKEN-of-44-characters';
    const recovered = { orgVaultId: 'ov-1', status: 'ACTIVE', kekVersion: 2, generatedToken: TOKEN, newShares: ['s1', 's2', 's3'] };
    const go = () => userEvent.click(screen.getAllByRole('button', { name: /continue/i })[0]!);
    const recover = async (answers: Array<() => Response | Promise<Response>>, onClose?: () => void) => {
      const bodies: unknown[] = [];
      server.use(
        http.post('/organizations/:orgId/vault/recover', async ({ request }) => {
          bodies.push(await request.json());
          return answers[Math.min(bodies.length, answers.length) - 1]!() as never;
        }),
      );
      const view = renderWiz(onClose as never);
      await go();
      await userEvent.type(screen.getAllByRole('textbox')[0]!, 'ONE');
      await userEvent.type(screen.getAllByRole('textbox')[1]!, 'TWO');
      await go();
      await go();
      await userEvent.click(screen.getByRole('button', { name: /^recover$/i }));
      return { ...view, bodies };
    };
    const verifies = (answer: () => Response) => {
      const asked: unknown[] = [];
      server.use(http.post('/organizations/:orgId/vault/verify-token', async ({ request }) => { asked.push(await request.json()); return answer() as never; }));
      return asked;
    };
    const typeToken = async (token: string) => {
      const field = await screen.findByLabelText(/type the new token in again/i);
      await userEvent.clear(field);
      await userEvent.type(field, token);
      if (screen.getByRole('checkbox').getAttribute('aria-checked') !== 'true') await userEvent.click(screen.getByRole('checkbox'));
      await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    };
    const confirm = vi.spyOn(window, 'confirm');
    afterEach(() => confirm.mockReset());

    it('and svc says that it opens the vault', async () => {
      const asked = verifies(() => HttpResponse.json({ valid: true }));
      const { onClose } = await recover([() => HttpResponse.json(recovered)]);
      await typeToken('something else');
      expect(await screen.findByText(/not the token shown above/i)).toBeInTheDocument();
      expect(asked).toEqual([]); // each wrong one would count towards the lockout
      await typeToken(TOKEN);
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(asked).toEqual([{ orgToken: TOKEN }]);
    });

    it('a failure of svc is not shown as a wrong token, and only then one may leave without the check', async () => {
      verifies(() => new HttpResponse(null, { status: 503 }));
      const { onClose } = await recover([() => HttpResponse.json(recovered)]);
      expect(await screen.findByText(TOKEN)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /close without/i })).not.toBeInTheDocument();
      await typeToken(TOKEN);
      expect(await screen.findByText(/could not be checked/i)).toBeInTheDocument();
      expect(screen.queryByText(/didn't match/i)).not.toBeInTheDocument();
      expect(screen.getByText(TOKEN)).toBeInTheDocument();
      confirm.mockReturnValueOnce(false);
      await userEvent.click(screen.getByRole('button', { name: /close without/i }));
      expect(onClose).not.toHaveBeenCalled();
      confirm.mockReturnValueOnce(true);
      await userEvent.click(screen.getByRole('button', { name: /close without/i }));
      expect(onClose).toHaveBeenCalled();
      expect(confirm).toHaveBeenLastCalledWith(expect.stringMatching(/not checked the new token/i));
    });

    it('also when nothing is there to be saved, as with a token of one\'s own and no shares', async () => {
      verifies(() => HttpResponse.json({ valid: false }));
      await recover([() => HttpResponse.json({ ...recovered, generatedToken: undefined, newShares: undefined })]);
      await userEvent.type(await screen.findByLabelText(/type the new token in again/i), 'mine');
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(await screen.findByText(/that token didn't match/i)).toBeInTheDocument();
    });

    it('when the answer was lost, the same request is sent again, and leaving before that is asked about', async () => {
      const { onClose, bodies } = await recover([() => HttpResponse.error(), () => HttpResponse.json({ message: 'ROTATION_IN_PROGRESS' }, { status: 409 }), () => HttpResponse.json(recovered)]);
      expect(await screen.findByRole('alert')).toHaveTextContent(/within ten minutes/i);
      expect(screen.queryByRole('button', { name: /back/i })).not.toBeInTheDocument(); // other shares would not do
      expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
      confirm.mockReturnValueOnce(false);
      await userEvent.click(screen.getByRole('button', { name: /cancel/i }));
      expect(onClose).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: /send again/i }));
      expect(await screen.findByText(/a rotation is currently in progress/i)).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /send again/i })); // still not known what the first did
      expect(await screen.findByText(TOKEN)).toBeInTheDocument();
      expect(bodies).toEqual(Array(3).fill({ shares: ['ONE', 'TWO'] }));
    });

    it('says that it may be too late when the shares are then refused', async () => {
      await recover([() => HttpResponse.error(), () => HttpResponse.json({ message: 'CANARY_MISMATCH' }, { status: 422 })]);
      await userEvent.click(await screen.findByRole('button', { name: /send again/i }));
      expect(await screen.findByText(/first attempt went through/i)).toBeInTheDocument();
    });

    it('nothing of the token stays after the wizard is closed', async () => {
      const { onClose, qc, unmount } = await recover([() => HttpResponse.json(recovered)]);
      await typeToken(TOKEN);
      await waitFor(() => expect(onClose).toHaveBeenCalled());
      unmount();
      await waitFor(() => expect(qc.getMutationCache().getAll()).toEqual([]), { timeout: 3000 });
      expect(JSON.stringify(qc.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(TOKEN);
    });
  });
});
