import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { ReactNode } from 'react';
import { client } from '@/api/client';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/auth/authStore';
import { usePipelineRun } from '@/modals/AssistantPanel/PipelinePane/usePipelineRun';
import { PublishButton } from '../PublishButton';
import { RunButton } from '../RunButton';
import { TestRunButton } from '../TestRunButton';
import { VertexRunButton } from '../nodes/VertexRunButton';
import { CanvasRunControlsContext } from '../nodes/CanvasRunControlsContext';
import { DataInput } from '../nodes/inputs/DataInput';

vi.mock('@xyflow/react', () => ({ useNodes: () => [{ id: 'v1', data: {} }], useEdges: () => [] }));
vi.mock('../hooks/usePublishedRunInputFields', () => ({ usePublishedRunInputFields: () => ({ inputFields: [], hasTypedInputs: false }) }));

const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const wrapper = ({ children }: { children: ReactNode }) => (
  <MemoryRouter initialEntries={['/flows/flow-1']}>
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  </MemoryRouter>
);
const flow = { flowId: 'flow-1', isActive: true };
const controls = { flowId: 'flow-1', activeFlowRunId: null, canExecute: true, dirty: false, ensureSaved: async () => true, onRunStarted: () => {}, onNodeInputChange: () => {}, onNodeInputNormalize: () => {} };

/** The panel of a step, whose JSON somebody began to change: nothing to save yet, so the flow is not dirty. */
const Panel = () => <div data-step-settings=""><DataInput value={{ a: 1 }} onChange={() => {}} /></div>;
const typeHalf = () => userEvent.type(screen.getByRole('textbox'), 'x');
const alerts = () => useAlertStore.getState().alerts.map((a) => a.title);

beforeEach(() => {
  useAlertStore.setState({ alerts: [] });
  vi.spyOn(client, 'get').mockResolvedValue({ data: {} });
  vi.spyOn(client, 'post').mockResolvedValue({ data: { flowRunId: 'run-1' } });
});
afterEach(() => { vi.restoreAllMocks(); useAuthStore.setState(useAuthStore.getInitialState(), true); qc.clear(); });

describe('text that is half typed in a step of a saved flow', () => {
  it.each([
    ['a test run', 'test-run-button', <TestRunButton key="t" flow={flow} orgId="org-1" canExecute canEdit dirty={false} onStarted={() => {}} />, 'Not started: the text in a field cannot be read. The field says what is wrong.'],
    ['the run of one step', 'vertex-run-button', <CanvasRunControlsContext.Provider key="v" value={controls}><VertexRunButton vertexId="v1" /></CanvasRunControlsContext.Provider>, 'Not started: the text in a field cannot be read. The field says what is wrong.'],
    ['a publish', 'publish-button', <PublishButton key="p" orgId="org-1" flowId="flow-1" dirty={false} draftVersionId="v2" publishedVersionId="v1" canPublish />, 'Not published: the text in a field cannot be read. The field says what is wrong.'],
  ])('stops %s, which would take the value before it', async (_name, button, ui, message) => {
    render(<><Panel />{ui}</>, { wrapper });
    await typeHalf();
    await userEvent.click(screen.getByTestId(button));
    expect(alerts()).toEqual([message]);
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();

    await userEvent.type(screen.getByRole('textbox'), '{backspace}');
    await userEvent.click(screen.getByTestId(button));
    if (button === 'publish-button') expect(await screen.findByRole('dialog')).toBeInTheDocument();
    else await waitFor(() => expect(client.post).toHaveBeenCalledOnce());
  });

  it('has a run of the published version ask first, as other unsaved changes do', async () => {
    render(<><Panel /><RunButton flow={flow} orgId="org-1" canExecute dirty={false} publishedVersionId="v1" onStarted={() => {}} /></>, { wrapper });
    await typeHalf();
    await userEvent.click(screen.getByTestId('run-button'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();
  });

  it('stops the test of the assistant', async () => {
    render(<Panel />, { wrapper });
    await typeHalf();
    const { result } = renderHook(() => usePipelineRun('org-1', 'flow-1'), { wrapper });
    await act(async () => { await expect(result.current.kickOff('{}')).rejects.toThrow('unreadable-field'); });
    expect(client.post).not.toHaveBeenCalled();
  });
});
