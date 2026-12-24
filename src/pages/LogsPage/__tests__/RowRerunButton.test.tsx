import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunStatusENUM, RunTriggerENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { RerunOptionsDTO } from '@kineticflux/shared-dto/runs/rerunOptions.dto';
import { useAlertStore } from '@/stores/alertStore';
import { RowRerunButton } from '../RowRerunButton';

const navigateMock = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof ReactRouter>('react-router');
  return { ...actual, useNavigate: () => navigateMock };
});

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));
import { client } from '@/api/client';

function baseRun(overrides: Partial<FlowRun> = {}): FlowRun {
  return {
    flowRunId: 'run-aaa111',
    flowId: 'flow-1',
    organizationId: 'org-1',
    status: RunStatusENUM.SUCCEEDED,
    triggeredBy: RunTriggerENUM.WEBHOOK,
    ...overrides,
  } as FlowRun;
}

function preflight(overrides: Partial<RerunOptionsDTO> = {}): RerunOptionsDTO {
  return {
    rerunnable: true,
    hasOriginalInputs: false,
    flowRequiresInput: false,
    flowRequiresInputOriginal: false,
    versionDiffers: false,
    flowDeleted: false,
    flowPublished: true,
    ...overrides,
  };
}

function renderButton(run: FlowRun = baseRun()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <RowRerunButton run={run} orgId="org-1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  navigateMock.mockReset();
  vi.mocked(client.get).mockReset();
  vi.mocked(client.post).mockReset();
  useAlertStore.setState({ alerts: [] });
});

describe('RowRerunButton', () => {
  it('renders the trigger icon and does NOT fetch the run detail on render (lazy preflight)', () => {
    renderButton();
    expect(screen.getByRole('button', { name: 'Rerun' })).toBeInTheDocument();
    expect(client.get).not.toHaveBeenCalled();
  });

  it('lazily fetches the run detail on click', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: { ...baseRun(), rerunOptions: preflight() } });
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole('button', { name: 'Rerun' }));

    await waitFor(() =>
      expect(client.get).toHaveBeenCalledWith('/organizations/org-1/runs/run-aaa111'),
    );
  });

  it('opens the rerun menu with a single plain button when the preflight has one enabled action', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: { ...baseRun(), rerunOptions: preflight({ hasOriginalInputs: false, flowRequiresInput: false }) },
    });
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole('button', { name: 'Rerun' }));

    expect(await screen.findByRole('button', { name: /re-run without input/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /more rerun options/i })).toBeNull();
  });

  it('opens a split button with a chevron when the preflight has multiple actions', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: { ...baseRun(), rerunOptions: preflight({ hasOriginalInputs: true, flowRequiresInput: false }) },
    });
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole('button', { name: 'Rerun' }));

    expect(await screen.findByRole('button', { name: /re-run with original input/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /more rerun options/i })).toBeInTheDocument();
  });

  it('fires the rerun request and navigates to the new run on menu selection', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: { ...baseRun(), rerunOptions: preflight() },
    });
    vi.mocked(client.post).mockResolvedValue({ data: { flowRunId: 'run-new222' } });
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole('button', { name: 'Rerun' }));
    await user.click(await screen.findByRole('button', { name: /re-run without input/i }));

    await waitFor(() =>
      expect(client.post).toHaveBeenCalledWith('/organizations/org-1/runs/run-aaa111/rerun', {
        inputMode: 'NONE',
      }),
    );
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/organizations/org-1/runs/run-new222/inspect'),
    );
  });

  it('offers the version of the run when the flow has its trigger no more', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: { ...baseRun(), rerunOptions: preflight({ hasOriginalInputs: true, flowRequiresInput: true }) } });
    vi.mocked(client.post)
      .mockRejectedValueOnce(new AxiosError('409', undefined, undefined, undefined, { status: 409, data: { code: 'RUN_TRIGGER_GONE' } } as never))
      .mockResolvedValueOnce({ data: { flowRunId: 'run-new222' } });
    const user = userEvent.setup();
    renderButton();
    await user.click(screen.getByRole('button', { name: 'Rerun' }));
    await user.click(await screen.findByRole('button', { name: /re-run with original input/i }));
    await waitFor(() => expect(useAlertStore.getState().alerts[0]).toMatchObject({ title: 'This run was not run again: its trigger is gone', action: { label: 'Run the version this run used' } }));

    const { onClick } = useAlertStore.getState().alerts[0]!.action!;
    onClick();
    expect(useAlertStore.getState().alerts).toEqual([]);
    onClick(); // a double click
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/organizations/org-1/runs/run-new222/inspect'));
    expect(vi.mocked(client.post).mock.calls.map(([, body]) => body)).toEqual([{ inputMode: 'ORIGINAL' }, { inputMode: 'ORIGINAL', versionMode: 'ORIGINAL' }]);
  });

  it('surfaces a localized error toast and reverts to the icon when the preflight fetch fails', async () => {
    vi.mocked(client.get).mockRejectedValue(new Error('boom'));
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole('button', { name: 'Rerun' }));

    await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(1));
    // Synthetic error (not an API response) — the toast must use the
    // translated copy, not a raw English Error.message leaking through.
    expect(useAlertStore.getState().alerts[0]!.title).toBe(
      'Failed to load rerun options. Please try again.',
    );
    expect(screen.getByRole('button', { name: 'Rerun' })).not.toBeDisabled();
  });

  it('surfaces the DISTINCT "not rerunnable" toast (not the fetch-failure copy) and reverts to the icon when the preflight resolves as deterministically ineligible (race)', async () => {
    vi.mocked(client.get).mockResolvedValue({
      data: { ...baseRun(), rerunOptions: preflight({ rerunnable: false }) },
    });
    const user = userEvent.setup();
    renderButton();

    await user.click(screen.getByRole('button', { name: 'Rerun' }));

    await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(1));
    // Deterministic ineligibility (deriveRerunActions resolved null, no
    // network error) — distinct copy from the fetch-failure toast, since
    // "Please try again" is misleading when a retry would resolve the same way.
    expect(useAlertStore.getState().alerts[0]!.title).toBe("This run can't be rerun.");
    expect(screen.getByRole('button', { name: 'Rerun' })).toBeInTheDocument();
  });

  it('stops the click from propagating to a wrapping row handler', async () => {
    vi.mocked(client.get).mockResolvedValue({ data: { ...baseRun(), rerunOptions: preflight() } });
    const rowClick = vi.fn();
    const user = userEvent.setup();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <div onClick={rowClick}>
            <RowRerunButton run={baseRun()} orgId="org-1" />
          </div>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Rerun' }));

    expect(rowClick).not.toHaveBeenCalled();
  });
});
