import { beforeEach, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import type * as ReactRouter from 'react-router';
import type { FlowRun } from '@kineticflux/shared-dto/runs/flowRun.entity';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { renderWithProviders } from '@/test/renderWithProviders';
import { client } from '@/api/client';
import { useAlertStore } from '@/stores/alertStore';
import { RunInspectHeader } from '../RunInspectHeader';

const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router', async (original) => ({ ...(await original<typeof ReactRouter>()), useNavigate: () => navigate }));
vi.mock('@/api/client', () => ({ client: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/auth/authStore', () => ({ useAuthStore: (select: (s: object) => unknown) => select({ hasPermission: () => true }) }));
vi.mock('../DiagnoseWithAssistButton', () => ({ DiagnoseWithAssistButton: () => null }));

const run = {
  flowRunId: 'run-aaa111', flowId: 'f', organizationId: 'o', status: RunStatusENUM.FAILED,
  rerunOptions: { rerunnable: true, hasOriginalInputs: true, flowRequiresInput: true, flowRequiresInputOriginal: true, versionDiffers: false, flowDeleted: false, flowPublished: true },
} as FlowRun;
const triggerGone = () => new AxiosError('409', undefined, undefined, undefined, { status: 409, data: { code: 'RUN_TRIGGER_GONE' } } as never);
const post = vi.mocked(client.post);

beforeEach(() => {
  navigate.mockReset();
  post.mockReset();
  useAlertStore.setState({ alerts: [] });
});

it('offers the version of the run when its trigger is gone, and starts one run for a double click', async () => {
  post.mockRejectedValueOnce(triggerGone()).mockResolvedValue({ data: { flowRunId: 'run-new' } });
  renderWithProviders(<RunInspectHeader run={run} orgId="o" flowName="F" />);
  await userEvent.click(screen.getByRole('button', { name: /re-run with original input/i }));
  await waitFor(() => expect(useAlertStore.getState().alerts).toMatchObject([{ action: { label: 'Run the version this run used' } }]));

  const { onClick } = useAlertStore.getState().alerts[0]!.action!;
  onClick();
  expect(useAlertStore.getState().alerts).toEqual([]);
  onClick();
  await waitFor(() => expect(navigate).toHaveBeenCalledExactlyOnceWith('/organizations/o/runs/run-new/inspect'));
  expect(post.mock.calls).toEqual([
    ['/organizations/o/runs/run-aaa111/rerun', { inputMode: 'ORIGINAL' }],
    ['/organizations/o/runs/run-aaa111/rerun', { inputMode: 'ORIGINAL', versionMode: 'ORIGINAL' }],
  ]);
});

it('says it again, with the button, when the version of the run is refused as well', async () => {
  post.mockRejectedValue(triggerGone());
  renderWithProviders(<RunInspectHeader run={run} orgId="o" flowName="F" />);
  await userEvent.click(screen.getByRole('button', { name: /re-run with original input/i }));
  await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(1));
  const first = useAlertStore.getState().alerts[0]!;
  first.action!.onClick();
  await waitFor(() => expect(useAlertStore.getState().alerts).toHaveLength(1));
  first.action!.onClick(); // the button of before, not the one that is shown
  expect(useAlertStore.getState().alerts).toHaveLength(1);
  expect(post).toHaveBeenCalledTimes(2);
});

it('uses flexible wrapped header height, UUID suffix, and non-wrapping action buttons', () => {
  const longRun = { ...run, flowRunId: '01a2cd90-0000-7000-8000-deadbeef' } as FlowRun;
  renderWithProviders(<RunInspectHeader run={longRun} orgId="o" flowName="Long Flow Name" />);
  const header = screen.getByRole('banner');
  expect(header).toHaveClass('min-h-12', 'flex-wrap');
  expect(header).not.toHaveClass('h-12');
  expect(screen.getByText(/…deadbeef/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /re-run with original input/i })).toHaveClass('whitespace-nowrap');
});

it('shows Stop on in-progress runs and switches immediately to Cancelling…', async () => {
  let resolveCancel: (() => void) | undefined;
  post.mockImplementationOnce(() => new Promise((resolve) => { resolveCancel = () => resolve({ data: undefined }); }));
  const onCancelRequested = vi.fn();
  const runningRun = { ...run, status: RunStatusENUM.RUNNING, rerunOptions: undefined } as FlowRun;
  renderWithProviders(<RunInspectHeader run={runningRun} orgId="o" flowName="F" onCancelRequested={onCancelRequested} />);

  const btn = screen.getByTestId('inspect-stop-button');
  expect(btn).toHaveTextContent('Stop');
  await userEvent.click(btn);
  expect(btn).toBeDisabled();
  expect(btn).toHaveTextContent('Cancelling…');

  resolveCancel?.();
  await waitFor(() => expect(onCancelRequested).toHaveBeenCalledOnce());
  expect(post).toHaveBeenCalledWith('/organizations/o/runs/run-aaa111/cancel');
});
