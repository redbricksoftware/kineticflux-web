import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
    ['an outage', () => HttpResponse.error(), /network|connection|reach/i],
    ['a server error', () => new HttpResponse(null, { status: 500 }), /server/i],
    ['a running rotation', () => HttpResponse.json({ message: 'ROTATION_IN_PROGRESS' }, { status: 409 }), /a rotation is currently in progress/i],
    ['a refused token', () => HttpResponse.json({ message: 'The new token is too weak' }, { status: 400 }), /the new token is too weak/i],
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
    await userEvent.click(screen.getByRole('button', { name: /^recover$/i }));
    await waitFor(() => expect(bodies).toEqual([{ shares: ['ONE', 'TWO'] }, { shares: ['ONE', 'TWO'] }]));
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
    await waitFor(() =>
      expect(
        screen.getByText(/these shares do not open the vault/i),
      ).toBeInTheDocument(),
    );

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
});
