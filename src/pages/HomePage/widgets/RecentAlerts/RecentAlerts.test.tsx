import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AlertSeverityENUM } from '@kineticflux/shared-dto/enums/index';

vi.mock('@/api/client', () => ({
  client: { get: vi.fn() },
}));

import { client } from '@/api/client';
import { axiosResponse } from '@/test/axiosResponse';
import { RecentAlerts } from './RecentAlerts';

beforeEach(() => {
  vi.clearAllMocks();
});

function renderWithClient(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RecentAlerts', () => {
  it('shows empty checkmark state when no alerts', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse([]));
    renderWithClient(<RecentAlerts orgId="org-1" />);
    await waitFor(() => expect(screen.getByText(/No active alerts/)).toBeInTheDocument());
  });

  it('renders alert titles when present', async () => {
    vi.mocked(client.get).mockResolvedValueOnce(axiosResponse([
      { alertId: 'a1', severity: AlertSeverityENUM.ERROR, title: 'Slack flow failed', ageMs: 60000, sourceRunId: 'run-1' },
      { alertId: 'a2', severity: AlertSeverityENUM.WARNING, title: 'Stripe slowdown', ageMs: 300000, sourceRunId: null },
    ]));
    renderWithClient(<RecentAlerts orgId="org-1" />);
    await waitFor(() => expect(screen.getByText('Slack flow failed')).toBeInTheDocument());
    expect(screen.getByText('Stripe slowdown')).toBeInTheDocument();
    // ageMs is converted to a localized relative-time string via formatRelativeTime;
    // exact wording varies by locale/Intl implementation so test for presence of
    // the age labels without asserting the exact English text.
    expect(screen.getAllByText(/minute(s)? ago|ago/i).length).toBeGreaterThanOrEqual(1);
  });

  it('shows error banner on fetch failure', async () => {
    vi.mocked(client.get).mockRejectedValueOnce(new Error('boom'));
    renderWithClient(<RecentAlerts orgId="org-1" />);
    await waitFor(() => expect(screen.getByText(/Couldn't load alerts/)).toBeInTheDocument());
  });

  it('localizes known flow alert title patterns in Spanish', async () => {
    const i18n = (await import('@/i18n')).default;
    const esCommon = (await import('@/i18n/resources/es/common.json')).default;
    const { act } = await import('@testing-library/react');
    const prev = i18n.language;
    i18n.addResourceBundle('es', 'common', esCommon, true, true);
    await act(async () => {
      await i18n.changeLanguage('es');
    });
    try {
      vi.mocked(client.get).mockResolvedValueOnce(axiosResponse([
        { alertId: 'a1', severity: AlertSeverityENUM.ERROR, title: 'Flow "Daily Sync" failed', ageMs: 60000, sourceRunId: 'run-1' },
        { alertId: 'a2', severity: AlertSeverityENUM.SUCCESS, title: 'Flow "Daily Sync" recovered', ageMs: 30000, sourceRunId: null },
      ]));
      renderWithClient(<RecentAlerts orgId="org-1" />);
      await waitFor(() => expect(screen.getByText('El flujo "Daily Sync" falló')).toBeInTheDocument());
      expect(screen.getByText('El flujo "Daily Sync" se recuperó')).toBeInTheDocument();
    } finally {
      await act(async () => {
        await i18n.changeLanguage(prev);
      });
    }
  });
});
