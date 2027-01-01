import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunStatusENUM, RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { RunChainEntryDTO } from '@kineticflux/shared-dto/runs/rerunOptions.dto';
import { RunChainStrip } from '../RunChainStrip';

const fetchRunChainMock = vi.fn();
vi.mock('@/api/runs', () => ({
  fetchRunChain: (...args: unknown[]) => fetchRunChainMock(...args),
}));

function baseRun(overrides: Partial<FlowRun> = {}): FlowRun {
  return {
    flowRunId: 'run-b22222',
    flowId: 'flow-1',
    organizationId: 'org-1',
    status: RunStatusENUM.SUCCEEDED,
    triggeredBy: RunTriggerENUM.MANUAL_RERUN,
    parentFlowRunId: null,
    rootFlowRunId: null,
    ...overrides,
  } as FlowRun;
}

function entry(overrides: Partial<RunChainEntryDTO> = {}): RunChainEntryDTO {
  return {
    flowRunId: 'run-a11111',
    status: RunStatusENUM.SUCCEEDED,
    enqueuedAt: new Date('2026-07-18T10:00:00Z'),
    finishedAt: new Date('2026-07-18T10:00:05Z'),
    triggeredBy: RunTriggerENUM.MANUAL_UI,
    ...overrides,
  } as RunChainEntryDTO;
}

function renderStrip(run: FlowRun) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <RunChainStrip orgId="org-1" run={run} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fetchRunChainMock.mockReset();
});

describe('RunChainStrip', () => {
  it('fetches unconditionally on the root run (no chain markers) and renders when the chain has 3 entries', async () => {
    // A chain ROOT's own detail read carries no parentFlowRunId/rootFlowRunId
    // (it's the start of the chain, not a rerun of anything) — the strip must
    // still fetch and render here, not just on the reruns further down the chain.
    fetchRunChainMock.mockResolvedValue([
      entry({ flowRunId: 'run-b22222' }),
      entry({ flowRunId: 'run-x1' }),
      entry({ flowRunId: 'run-x2' }),
    ]);
    renderStrip(baseRun());

    await waitFor(() => expect(fetchRunChainMock).toHaveBeenCalledWith('org-1', 'run-b22222'));
    await screen.findByRole('list', { name: /rerun chain/i });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('fetches but renders nothing when the root run has no chain markers and the chain resolves to a single entry', async () => {
    fetchRunChainMock.mockResolvedValue([entry({ flowRunId: 'run-b22222' })]);
    renderStrip(baseRun());

    await waitFor(() => expect(fetchRunChainMock).toHaveBeenCalledWith('org-1', 'run-b22222'));
    expect(screen.queryByRole('list', { name: /rerun chain/i })).toBeNull();
  });

  it('renders nothing when the chain fetch resolves to a single entry (chainless)', async () => {
    fetchRunChainMock.mockResolvedValue([entry({ flowRunId: 'run-b22222' })]);
    renderStrip(baseRun({ flowRunId: 'run-b22222', parentFlowRunId: 'run-a11111' }));

    await waitFor(() => expect(fetchRunChainMock).toHaveBeenCalledWith('org-1', 'run-b22222'));
    expect(screen.queryByRole('list', { name: /rerun chain/i })).toBeNull();
  });

  it('fetches and renders when parentFlowRunId is set, keyed on [orgId, flowRunId]', async () => {
    fetchRunChainMock.mockResolvedValue([
      entry({ flowRunId: 'run-a11111', status: RunStatusENUM.SUCCEEDED }),
      entry({ flowRunId: 'run-b22222', status: RunStatusENUM.FAILED }),
    ]);
    renderStrip(baseRun({ flowRunId: 'run-b22222', parentFlowRunId: 'run-a11111' }));

    await waitFor(() => expect(fetchRunChainMock).toHaveBeenCalledWith('org-1', 'run-b22222'));
    await screen.findByRole('list', { name: /rerun chain/i });
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('fetches when rootFlowRunId is set (a run further down a chain)', async () => {
    fetchRunChainMock.mockResolvedValue([
      entry({ flowRunId: 'run-a11111' }),
      entry({ flowRunId: 'run-b22222' }),
      entry({ flowRunId: 'run-c33333' }),
    ]);
    renderStrip(baseRun({ flowRunId: 'run-c33333', rootFlowRunId: 'run-a11111' }));

    await waitFor(() => expect(fetchRunChainMock).toHaveBeenCalledWith('org-1', 'run-c33333'));
    await screen.findByRole('list', { name: /rerun chain/i });
  });

  it('renders the current run highlighted (not a link) and other entries as links to their inspect pages', async () => {
    fetchRunChainMock.mockResolvedValue([
      entry({ flowRunId: 'run-a11111', status: RunStatusENUM.SUCCEEDED }),
      entry({ flowRunId: 'run-b22222', status: RunStatusENUM.FAILED }),
    ]);
    renderStrip(baseRun({ flowRunId: 'run-b22222', parentFlowRunId: 'run-a11111' }));

    await screen.findByRole('list', { name: /rerun chain/i });

    // Current run (run-b22222): highlighted, no link (uses last 8 chars).
    expect(screen.getByText(/current/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /n-b22222/i })).toBeNull();

    // Other run (run-a11111): a link to its own inspect page.
    const link = screen.getByRole('link', { name: /n-a11111/i });
    expect(link).toHaveAttribute('href', '/organizations/org-1/runs/run-a11111/inspect');
  });

  it('shows UUID suffixes so runs sharing a UUIDv7 prefix stay distinct', async () => {
    fetchRunChainMock.mockResolvedValue([
      entry({ flowRunId: '01a2cd90-0000-7000-8000-aaaa1111', enqueuedAt: new Date('2026-07-18T10:00:00Z') }),
      entry({ flowRunId: '01a2cd90-0000-7000-8000-bbbb2222', enqueuedAt: new Date('2026-07-18T11:00:00Z') }),
      entry({ flowRunId: '01a2cd90-0000-7000-8000-cccc3333', enqueuedAt: new Date('2026-07-18T12:00:00Z') }),
    ]);
    renderStrip(baseRun({ flowRunId: '01a2cd90-0000-7000-8000-cccc3333', rootFlowRunId: '01a2cd90-0000-7000-8000-aaaa1111' }));

    await screen.findByRole('list', { name: /rerun chain/i });
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]?.textContent).toContain('aaaa1111');
    expect(items[1]?.textContent).toContain('bbbb2222');
    expect(items[2]?.textContent).toContain('cccc3333');
  });
});
