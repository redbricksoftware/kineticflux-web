import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
});
