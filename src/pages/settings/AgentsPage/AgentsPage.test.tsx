import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import * as agentsApi from '@/api/agents/useAgents';
import { useAuthStore } from '@/auth/authStore';
import { AgentsPage } from './AgentsPage';

vi.mock('@/api/agents/useAgents', async (original) => ({ ...(await original<typeof agentsApi>()), useAgents: vi.fn() }));

const useAgents = agentsApi.useAgents as unknown as Mock;
const agent = { agentId: 'a-1', organizationId: 'o', name: 'Edge', status: 'ACTIVE', runsMaxConcurrent: 5, createdDate: '2026-01-01T00:00:00Z', updatedDate: '2026-01-01T00:00:00Z' };
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

function show(state: object) {
  useAgents.mockReturnValue({ data: undefined, isLoading: false, isError: false, refetch: vi.fn(), ...state });
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><AgentsPage /></MemoryRouter></QueryClientProvider>);
}

describe('AgentsPage', () => {
  beforeEach(() => useAuthStore.setState({ hasPermission: () => true }));

  it('says that the agents could not be loaded, not that there are none (web-057-06)', async () => {
    const refetch = vi.fn();
    show({ isError: true, refetch });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('No on-prem agents configured')).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('does not call an agent connected whose connection ended without a word (web-057-05)', () => {
    show({ data: [{ ...agent, connected: false, lastConnectedAt: daysAgo(5), lastDisconnectedAt: daysAgo(9) }] });
    expect(screen.getByText('Disconnected')).toBeInTheDocument();
    expect(screen.queryByText(/^Connected|Offline since/)).not.toBeInTheDocument();
  });

  it('says since when a connected agent is connected, not that it was last seen then (web-057-05)', () => {
    show({ data: [{ ...agent, connected: true, lastConnectedAt: daysAgo(5), lastDisconnectedAt: null }] });
    expect(screen.getByText(/^Connected · Connection opened 5/)).toBeInTheDocument();
    expect(screen.queryByText(/last seen/i)).not.toBeInTheDocument();
  });
});
