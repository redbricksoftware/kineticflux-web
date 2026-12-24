import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import type { GraphPayloadDTO } from '@kineticflux/shared-dto/templates/graphPayload.dto';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { useAlertStore } from '@/stores/alertStore';
import { IntegerInput } from '@/pages/FlowsCanvasPage/nodes/inputs/IntegerInput';
import { TestRunPanel } from '../index';

// Each stream that is opened, for the test to send on.
interface Stream {
  url: string;
  onopen: (res: Response) => Promise<void>;
  onmessage: (ev: { event: string; data: string; id: string }) => void;
  onclose: () => void;
  onerror: (err: unknown) => unknown;
  reject: (err: unknown) => void;
}
const streams: Stream[] = [];
vi.mock('@microsoft/fetch-event-source', () => ({
  EventStreamContentType: 'text/event-stream',
  fetchEventSource: vi.fn((url: string, init: Omit<Stream, 'url' | 'reject'>) =>
    new Promise((_resolve, reject) => streams.push({ ...init, url, reject }))),
}));

const props = {
  templateId: 't1',
  graph: { nodes: [{ id: 'n1', data: { label: 'Send a mail' } }], edges: [] } as unknown as GraphPayloadDTO,
  onClose: vi.fn(),
  runFlowOrgs: [{ orgId: 'a', orgName: 'Acme' }, { orgId: 'b', orgName: 'Beta' }],
};
const startButton = () => screen.queryByRole('button', { name: /start test run/i });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** As in the library: what onclose throws goes to onerror, and the stream is opened again. */
const close = (stream: Stream) =>
  act(() => {
    try {
      stream.onclose();
    } catch (err) {
      stream.onerror(err);
    }
  });
const send = (event: object) =>
  act(() => streams.at(-1)!.onmessage({ event: '', id: '', data: JSON.stringify({ ts: 'x', runId: 'run-1', ...event }) }));

/** What GET /runs/:id answers. */
let run: () => Response;
const started: string[] = [];

async function start() {
  fireEvent.click(startButton()!);
  await waitFor(() => expect(streams).toHaveLength(1));
  await act(() => streams[0]!.onopen(new Response('', { headers: { 'content-type': 'text/event-stream' } })));
}

beforeEach(() => {
  streams.length = 0;
  started.length = 0;
  useAlertStore.setState({ alerts: [] });
  run = () => HttpResponse.json({ flowRunId: 'run-1', status: 'RUNNING' });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  server.use(
    http.post('*/organizations/:orgId/flows/test-run', ({ params }) => {
      started.push(String(params.orgId));
      return HttpResponse.json({ runId: `run-${started.length}`, ephemeralFlowId: 'f' });
    }),
    http.get('*/organizations/:orgId/runs/:runId', () => run()),
    http.get('*/organizations/:orgId/runs/:runId/vertex-results', () => HttpResponse.json([])),
    http.get('*/admin/components', () => HttpResponse.json([])),
  );
});
afterEach(() => vi.useRealTimers());

describe('TestRunPanel', () => {
  it('shows a single organization as a line, and several as a choice', () => {
    const { unmount } = renderWithProviders(<TestRunPanel {...props} runFlowOrgs={[props.runFlowOrgs[0]!]} />);
    expect(screen.getByText(/Test run will use org: Acme/)).toBeInTheDocument();
    unmount();
    renderWithProviders(<TestRunPanel {...props} />);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('cannot start without an organization', () => {
    renderWithProviders(<TestRunPanel {...props} runFlowOrgs={[]} />);
    expect(startButton()).toBeDisabled();
  });

  it('starts nothing while a field of a step has text that cannot be read (web-931-04)', async () => {
    const { container } = renderWithProviders(<><div className="react-flow"><IntegerInput value={7} onChange={() => {}} /></div><TestRunPanel {...props} /></>);
    fireEvent.change(container.querySelector('input')!, { target: { value: '4-' } });
    fireEvent.click(startButton()!);
    expect(await screen.findByText('Enter a whole number.')).toBeInTheDocument();
    expect(useAlertStore.getState().alerts).toMatchObject([{ title: expect.stringMatching(/^Not started/) as string }]);
    expect(started).toEqual([]);
  });

  it('starts in the organization that is chosen, and can start again after another choice', async () => {
    renderWithProviders(<TestRunPanel {...props} />);
    await start();
    expect(screen.getByRole('button', { name: /running/i })).toBeDisabled();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'b' } });
    expect(startButton()).toBeEnabled();
    fireEvent.click(startButton()!);
    await waitFor(() => expect(started).toEqual(['a', 'b']));
  });

  it('shows how the run ended and why, without a link to a run that is deleted, and can start again (web-034-06, web-034-07)', async () => {
    renderWithProviders(<TestRunPanel {...props} />);
    await start();
    send({ type: 'run-started' });
    expect(await screen.findByRole('status')).toHaveTextContent('Status: Running');
    send({ type: 'vertex-failed', vertexId: 'n1', error: { errorType: 'X', code: null, message: 'No such address', retryable: false, userMessage: null } });
    send({ type: 'run-finished', status: 'FAILED' });

    expect(screen.getByRole('status')).toHaveTextContent('Status: Failed');
    expect(screen.getByRole('listitem')).toHaveTextContent('Send a mail: No such address');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(startButton()).toBeEnabled();

    fireEvent.click(startButton()!);
    await waitFor(() => expect(streams.at(-1)!.url).toContain('/runs/run-2/events'));
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
  });

  it('takes the outcome from svc when the event was missed (web-034-05)', async () => {
    renderWithProviders(<TestRunPanel {...props} />);
    await start();
    close(streams[0]!);
    expect(await screen.findByText(/live connection is interrupted/i)).toBeInTheDocument();
    run = () => HttpResponse.json({ flowRunId: 'run-1', status: 'SUCCEEDED' });
    await wait(6000);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Status: Succeeded'));
    expect(startButton()).toBeEnabled();
  });

  it('says that a run is over when svc has deleted it and no outcome came, on an open stream too (web-034-05)', async () => {
    renderWithProviders(<TestRunPanel {...props} />);
    await start();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Status: Running'));
    run = () => new HttpResponse(null, { status: 404 });
    await wait(6000);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/has ended, but its outcome did not arrive/i));
    expect(startButton()).toBeEnabled();
  });

  it('does not take a run for over that the replica does not have yet', async () => {
    let asked = 0;
    run = () => (++asked <= 2 ? new HttpResponse(null, { status: 404 }) : HttpResponse.json({ flowRunId: 'run-1', status: 'RUNNING' }));
    renderWithProviders(<TestRunPanel {...props} />);
    await start();
    await waitFor(() => expect(asked).toBe(2)); // at the start, and when the stream is open
    await wait(100);
    expect(screen.getByRole('button', { name: /running/i })).toBeDisabled();
    await wait(12_000);
    expect(asked).toBeGreaterThan(1);
    expect(screen.getByRole('status')).toHaveTextContent('Status: Running');
  });

  it('can start again when the stream is refused and the run cannot be read (web-034-04)', async () => {
    run = () => new HttpResponse(null, { status: 403 });
    renderWithProviders(<TestRunPanel {...props} />);
    fireEvent.click(startButton()!);
    await waitFor(() => expect(streams).toHaveLength(1));
    await act(async () => {
      await streams[0]!.onopen(new Response('', { status: 403 })).catch((e: unknown) => streams[0]!.reject(e));
    });
    expect(await screen.findByText(/live connection is interrupted/i)).toBeInTheDocument();
    await waitFor(() => expect(startButton()).toBeEnabled());
  });
});
