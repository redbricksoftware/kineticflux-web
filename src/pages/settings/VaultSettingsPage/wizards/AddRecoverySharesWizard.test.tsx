import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AddRecoverySharesWizard } from './AddRecoverySharesWizard';

function renderWiz(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AddRecoverySharesWizard open orgId="org-A" onClose={onClose} />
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
});
