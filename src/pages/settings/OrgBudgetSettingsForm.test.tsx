import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { setupI18nForTests } from '@/i18n/testUtils';
import { OrgBudgetSettingsForm } from './OrgBudgetSettingsForm';

setupI18nForTests();

vi.mock('../../api/budget', () => ({
  useOrgBudgetConfigForOrg: vi.fn(),
  useUpdateOrgBudgetConfigForOrg: vi.fn(),
}));

import { useOrgBudgetConfigForOrg, useUpdateOrgBudgetConfigForOrg } from '../../api/budget';
import i18n from '@/i18n';

function renderWithProviders(orgId = 'org-1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <I18nextProvider i18n={i18n}>
        <OrgBudgetSettingsForm orgId={orgId} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('OrgBudgetSettingsForm', () => {
  const mutateMock = vi.fn();

  beforeEach(() => {
    (useOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({
      data: {
        dailyCutoffCents: '500',
        dailyWarningCents: '400',
        monthlyCutoffCents: '50000',
        monthlyWarningCents: '40000',
        weeklyCutoffCents: null,
        weeklyWarningCents: null,
        yearlyCutoffCents: '1000000',
        yearlyWarningCents: '800000',
      },
      isLoading: false,
    });
    (useUpdateOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({
      mutate: mutateMock,
      isPending: false,
      isSuccess: false,
    });
    mutateMock.mockClear();
  });

  it('renders the form prefilled from the GET hook', () => {
    renderWithProviders();
    expect((screen.getByLabelText(/daily.*cutoff/i) as HTMLInputElement).value).toBe('500');
    expect((screen.getByLabelText(/monthly.*cutoff/i) as HTMLInputElement).value).toBe('50000');
  });

  it('submits the body shape that matches UpdateOrgBudgetConfigDTO', async () => {
    renderWithProviders();
    fireEvent.change(screen.getByLabelText(/monthly.*cutoff/i), { target: { value: '60000' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(mutateMock).toHaveBeenCalledTimes(1));
    const body = mutateMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(body.monthlyCutoffCents).toBe('60000');
  });

  it('flags pair-required when warning is set without cutoff', async () => {
    renderWithProviders();
    fireEvent.change(screen.getByLabelText(/daily.*cutoff/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(await screen.findByText(/both warning and cutoff/i)).toBeInTheDocument();
    expect(mutateMock).not.toHaveBeenCalled();
  });

  it('flags warning > cutoff', async () => {
    renderWithProviders();
    fireEvent.change(screen.getByLabelText(/daily.*warning/i), { target: { value: '900' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(await screen.findByText(/less than or equal to cutoff/i)).toBeInTheDocument();
    expect(mutateMock).not.toHaveBeenCalled();
  });

  it('flags yearly required when both yearly fields are blank', async () => {
    (useOrgBudgetConfigForOrg as ReturnType<typeof vi.fn>).mockReturnValue({
      data: null,
      isLoading: false,
    });
    renderWithProviders();
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    const errs = await screen.findAllByText(/yearly.*required|annuel.*obligatoire|anual.*obligatorio/i);
    expect(errs.length).toBeGreaterThan(0);
    expect(mutateMock).not.toHaveBeenCalled();
  });

  it('clears pair-required error after the user fixes the field and resubmits', async () => {
    renderWithProviders();
    // Blank out daily cutoff to trigger pair-required
    fireEvent.change(screen.getByLabelText(/daily.*cutoff/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(await screen.findByText(/both warning and cutoff/i)).toBeInTheDocument();

    // User fixes it
    fireEvent.change(screen.getByLabelText(/daily.*cutoff/i), { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    // Pair error should be gone
    await waitFor(() => {
      expect(screen.queryByText(/both warning and cutoff/i)).not.toBeInTheDocument();
    });
    // Mutation should fire now
    expect(mutateMock).toHaveBeenCalledTimes(1);
  });
});
