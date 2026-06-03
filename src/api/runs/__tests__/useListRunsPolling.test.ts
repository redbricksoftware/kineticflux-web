import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { createElement } from 'react';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { useListRuns } from '../useListRuns';
import { useFlowRuns } from '../useFlowRuns';
import { isTerminalRunStatus, runsRefetchInterval } from '../runStatus';

function makeRun(status: RunStatusENUM): FlowRun {
  return {
    flowRunId: `run-${status}`,
    organizationId: 'org-1',
    flowId: 'flow-1',
    status,
  } as unknown as FlowRun;
}

function makeWrapper() {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
  return { wrapper, qc };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// isTerminalRunStatus helper
// ---------------------------------------------------------------------------

describe('isTerminalRunStatus', () => {
  it('returns true for terminal statuses', () => {
    expect(isTerminalRunStatus(RunStatusENUM.SUCCEEDED)).toBe(true);
    expect(isTerminalRunStatus(RunStatusENUM.FAILED)).toBe(true);
    expect(isTerminalRunStatus(RunStatusENUM.CANCELLED)).toBe(true);
    expect(isTerminalRunStatus(RunStatusENUM.TIMED_OUT)).toBe(true);
  });

  it('returns false for non-terminal statuses', () => {
    expect(isTerminalRunStatus(RunStatusENUM.QUEUED)).toBe(false);
    expect(isTerminalRunStatus(RunStatusENUM.RUNNING)).toBe(false);
  });

  it('returns false for undefined', () => {
    expect(isTerminalRunStatus(undefined)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// runsRefetchInterval — the pure decision function used by both hooks
// ---------------------------------------------------------------------------

describe('runsRefetchInterval', () => {
  it('returns false when all runs are terminal', () => {
    expect(runsRefetchInterval([
      makeRun(RunStatusENUM.SUCCEEDED),
      makeRun(RunStatusENUM.FAILED),
    ])).toBe(false);
  });

  it('returns 15_000 when any run is non-terminal', () => {
    expect(runsRefetchInterval([
      makeRun(RunStatusENUM.SUCCEEDED),
      makeRun(RunStatusENUM.RUNNING),
    ])).toBe(15_000);
  });

  it('returns false for an empty list', () => {
    expect(runsRefetchInterval([])).toBe(false);
  });

  it('returns false for undefined (not yet loaded)', () => {
    expect(runsRefetchInterval(undefined)).toBe(false);
  });

  it('returns 15_000 for a single QUEUED run', () => {
    expect(runsRefetchInterval([makeRun(RunStatusENUM.QUEUED)])).toBe(15_000);
  });
});

// ---------------------------------------------------------------------------
// useListRuns — smoke: fetches data and uses runsRefetchInterval
// ---------------------------------------------------------------------------

describe('useListRuns — terminal-aware polling', () => {
  it('fetches and returns data; interval is false when all runs are terminal', async () => {
    const terminalRuns = [
      makeRun(RunStatusENUM.SUCCEEDED),
      makeRun(RunStatusENUM.FAILED),
    ];
    vi.mocked(client.get).mockResolvedValue({ data: terminalRuns });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useListRuns('org-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toHaveLength(2);
    // The interval decision for this loaded data must be false (all terminal)
    expect(runsRefetchInterval(result.current.data)).toBe(false);
  });

  it('interval is 15_000 when any run is non-terminal', async () => {
    const mixedRuns = [
      makeRun(RunStatusENUM.SUCCEEDED),
      makeRun(RunStatusENUM.RUNNING),
    ];
    vi.mocked(client.get).mockResolvedValue({ data: mixedRuns });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useListRuns('org-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(runsRefetchInterval(result.current.data)).toBe(15_000);
  });
});

// ---------------------------------------------------------------------------
// useFlowRuns — smoke: fetches data and uses runsRefetchInterval
// ---------------------------------------------------------------------------

describe('useFlowRuns — terminal-aware polling', () => {
  it('fetches and returns data; interval is false when all runs are terminal', async () => {
    const terminalRuns = [makeRun(RunStatusENUM.SUCCEEDED)];
    vi.mocked(client.get).mockResolvedValue({ data: terminalRuns });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(
      () => useFlowRuns({ orgId: 'org-1', flowId: 'flow-1' }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toHaveLength(1);
    expect(runsRefetchInterval(result.current.data)).toBe(false);
  });

  it('interval is 15_000 when any run is non-terminal', async () => {
    const activeRuns = [makeRun(RunStatusENUM.QUEUED)];
    vi.mocked(client.get).mockResolvedValue({ data: activeRuns });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(
      () => useFlowRuns({ orgId: 'org-1', flowId: 'flow-1' }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(runsRefetchInterval(result.current.data)).toBe(15_000);
  });
});
