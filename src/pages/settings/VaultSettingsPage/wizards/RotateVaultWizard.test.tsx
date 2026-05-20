import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { RotateVaultWizard } from './RotateVaultWizard';

function renderWiz(onClose = vi.fn()) {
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
      await screen.findByText(/wizard\.common\.errors\.canaryMismatch|that token didn't match/i),
    ).toBeInTheDocument();
  });

  it('commit fires only after the user ticks the saved-everything checkbox, then closes on success', async () => {
    let commitCalled = false;
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
      http.post('/organizations/:orgId/vault/rotate/commit', () => {
        commitCalled = true;
        return HttpResponse.json({
          orgVaultId: 'mv',
          organizationId: 'org-A',
          kekVersion: 2,
          rotatedAt: '2026-05-20T00:00:00Z',
        });
      }),
    );
    const onClose = vi.fn();
    renderWiz(onClose);
    await walkToRotate();
    await waitFor(() => expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument());

    // Done button is disabled before the user ticks the confirm checkbox.
    const doneBtn = screen.getByRole('button', { name: /wizard\.common\.done|^done$/i });
    expect(doneBtn).toHaveAttribute('aria-disabled', 'true');
    expect(commitCalled).toBe(false);

    // Tick the gate, then click Done.
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(doneBtn);

    await waitFor(() => expect(commitCalled).toBe(true));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('commit failure lands on the recoverable-incomplete terminal screen (user still holds the saved token)', async () => {
    server.use(
      http.post('/organizations/:orgId/vault/rotate/preview', () => HttpResponse.json(PREVIEW_OK)),
      http.post('/organizations/:orgId/vault/rotate/commit', () =>
        HttpResponse.json({ message: 'rewrap failed' }, { status: 500 }),
      ),
    );
    const onClose = vi.fn();
    renderWiz(onClose);
    await walkToRotate();
    await waitFor(() => expect(screen.getByTestId('one-time-secrets-display')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: /wizard\.common\.done|^done$/i }));

    expect(
      await screen.findByText(/wizard\.rotate\.terminal\.incomplete|rotation didn't finish/i),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /wizard\.common\.done|^done$/i }));
    expect(onClose).toHaveBeenCalled();
  });
});
