import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { RunStatusENUM, RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunHistoryTab } from '../RunHistoryTab';

const useFlowRunsMock = vi.fn();
vi.mock('@/api/runs/useFlowRuns', () => ({
  useFlowRuns: (...args: unknown[]) => useFlowRunsMock(...args),
}));

function run(overrides: Partial<FlowRun>): FlowRun {
  return {
    flowRunId: 'run-a1111111',
    flowId: 'flow-1',
    organizationId: 'org-1',
    triggeredBy: RunTriggerENUM.MANUAL_UI,
    enqueuedAt: '2026-07-18T10:00:00Z',
    startedAt: '2026-07-18T10:00:00Z',
    finishedAt: null,
    ...overrides,
  } as FlowRun;
}

function renderTab() {
  return render(
    <MemoryRouter>
      <RunHistoryTab orgId="org-1" flowId="flow-1" dirty={false} onSave={vi.fn()} onDiscard={vi.fn()} />
    </MemoryRouter>,
  );
}

describe('RunHistoryTab', () => {
  // Task 8 fix round 1: statusDotClass used to be a second, divergent
  // enum→color literal (RUNNING blue, CANCELLED gray) that disagreed with
  // StatusBadge's canonical STATUS_STYLES families (RUNNING amber, CANCELLED
  // zinc). This pins the row dot to the shared STATUS_DOT_CLASS export.
  it('renders the RUNNING row dot in the canonical amber family, not blue', () => {
    useFlowRunsMock.mockReturnValue({
      data: [run({ flowRunId: 'run-running1', status: RunStatusENUM.RUNNING })],
      isLoading: false,
      isError: false,
    });

    renderTab();

    const dot = document.querySelector('.h-2.w-2.rounded-full.shrink-0');
    expect(dot).not.toBeNull();
    expect(dot?.className).toContain('bg-amber-500');
    expect(dot?.className).not.toContain('bg-blue-500');
  });

  it('renders the CANCELLED row dot in the canonical zinc family, not gray', () => {
    useFlowRunsMock.mockReturnValue({
      data: [run({ flowRunId: 'run-cancelled1', status: RunStatusENUM.CANCELLED })],
      isLoading: false,
      isError: false,
    });

    renderTab();

    const dot = document.querySelector('.h-2.w-2.rounded-full.shrink-0');
    expect(dot).not.toBeNull();
    expect(dot?.className).toContain('bg-zinc-400');
    expect(dot?.className).not.toContain('bg-gray-400');
  });

  it('renders the QUEUED row dot in the canonical blue family, not yellow', () => {
    useFlowRunsMock.mockReturnValue({
      data: [run({ flowRunId: 'run-queued1', status: RunStatusENUM.QUEUED })],
      isLoading: false,
      isError: false,
    });

    renderTab();

    const dot = document.querySelector('.h-2.w-2.rounded-full.shrink-0');
    expect(dot).not.toBeNull();
    expect(dot?.className).toContain('bg-blue-500');
    expect(dot?.className).not.toContain('bg-yellow-500');
  });

  it('renders the run row list when data is present', () => {
    useFlowRunsMock.mockReturnValue({
      data: [run({ status: RunStatusENUM.SUCCEEDED })],
      isLoading: false,
      isError: false,
    });

    renderTab();

    expect(screen.getByRole('list')).toBeInTheDocument();
  });
});
