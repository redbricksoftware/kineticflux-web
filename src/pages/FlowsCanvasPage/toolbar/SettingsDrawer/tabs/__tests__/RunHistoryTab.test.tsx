import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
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

describe('RunHistoryTab: leaving an edited canvas for a run', () => {
  // The guard of the page is real: it is what asked a second time.
  function Page({ save }: { save: () => Promise<boolean> }) {
    const [dirty, setDirty] = useState(true);
    useUnsavedChangesGuard(dirty);
    return (
      <RunHistoryTab
        orgId="org-1"
        flowId="flow-1"
        dirty={dirty}
        onSave={async () => {
          const saved = await save();
          if (saved) setDirty(false);
          return saved;
        }}
        onDiscard={() => setDirty(false)}
      />
    );
  }

  async function open(save: () => Promise<boolean> = () => Promise.resolve(true)) {
    useFlowRunsMock.mockReturnValue({ data: [run({ status: RunStatusENUM.SUCCEEDED })], isLoading: false, isError: false });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    confirm.mockClear();
    const router = createMemoryRouter(
      [
        { path: '/', element: <Page save={save} /> },
        { path: '*', element: <p>elsewhere</p> },
      ],
      { initialEntries: ['/'] },
    );
    render(<RouterProvider router={router} />);
    await userEvent.click(screen.getByRole('button', { name: /run-a111/ }));
    return { router, confirm };
  }

  it.each(['Discard', 'Save'])('asks once: "%s" leads to the run (web-047-02)', async (answer) => {
    const { router, confirm } = await open();
    await userEvent.click(screen.getByRole('button', { name: new RegExp(answer, 'i') }));
    expect(await screen.findByText('elsewhere')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/organizations/org-1/runs/run-a1111111/inspect');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('stays on the canvas when the save failed (web-047-01)', async () => {
    const { router, confirm } = await open(() => Promise.resolve(false));
    await userEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(router.state.location.pathname).toBe('/');
    expect(confirm).not.toHaveBeenCalled();
  });

  it('is still asked about by the guard when anything else leaves the page', async () => {
    const { router, confirm } = await open();
    await router.navigate('/other');
    await vi.waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(router.state.location.pathname).toBe('/');
  });
});
