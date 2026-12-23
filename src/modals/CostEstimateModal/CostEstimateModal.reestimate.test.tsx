import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import { client } from '@/api/client';
import { axiosResponse } from '@/test/axiosResponse';
import { makeAxiosError } from '@/test/makeAxiosError';
import { renderWithProviders } from '@/test/renderWithProviders';
import { CostEstimateView } from './CostEstimateModal';

const contract = (componentId: string, costContract: object) => ({ componentId, costContract });
vi.mock('@/hooks/useComponentManifests', () => ({
  useManifests: () => new Map([
    contract('db', { kind: 'dbCall', outputSize: { kind: 'unknown' } }),
    contract('http', { kind: 'apiCall', pricePerCallMicros: '0', outputSize: { kind: 'fixed', chars: 9 } }),
    contract('agent', { kind: 'agent' }),
    contract('llm', { kind: 'llmHandle' }),
    contract('loop', { kind: 'loop' }),
  ].map((m) => [m.componentId, m])),
}));

const node = (id: string, label: string) => ({ id, position: { x: 0, y: 0 }, data: { componentId: id, label } });
const flowData = { nodes: [node('db', 'Orders'), node('http', 'Call'), node('agent', 'Writer'), node('llm', 'Model'), node('loop', 'Each')], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } as unknown as FlowGraph;

const usd = { lowUsd: '0.001000', expectedUsd: '0.005000', highUsd: '1.000000', resolvedModelId: null };
/** As svc: a given count comes back as the one used. */
const estimate = (body: Body) => ({
  perVertex: [
    { ...usd, vertexId: 'agent', componentName: 'agent', llmVendor: 'kineticflux', agentExpectedIterations: body.expectedIterationsByAgentVertexId?.agent ?? 5, agentMaxIterations: 10 },
    { ...usd, vertexId: 'llm', componentName: 'llm', llmVendor: 'kineticflux' },
    { ...usd, vertexId: 'loop', componentName: 'loop', loopIterationsUsed: body.iterationsByLoopVertexId?.loop ?? 3, loopIterationsSource: body.iterationsByLoopVertexId?.loop === undefined ? 'default' : 'override' },
  ],
  total: usd,
  warnings: [],
});
interface Body {
  sampleSizesByVertexId: Record<string, number>;
  iterationsByLoopVertexId?: Record<string, number>;
  expectedIterationsByAgentVertexId?: Record<string, number>;
}

const bodies: Body[] = [];
const post = vi.spyOn(client, 'post');
const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
const button = (name: string) => screen.getByRole('button', { name });
const again = async () => {
  const before = bodies.length;
  fireEvent.click(button('Re-estimate'));
  await waitFor(() => expect(bodies).toHaveLength(before + 1));
  await act(async () => {
    await Promise.allSettled(post.mock.results.map((r) => r.value as Promise<unknown>));
    await new Promise((resolve) => setTimeout(resolve)); // the query library tells the page in a later task
  });
  expect(screen.queryByText('Estimating…')).not.toBeInTheDocument();
};

beforeEach(() => {
  bodies.length = 0;
  vi.spyOn(client, 'get').mockResolvedValue(axiosResponse({ sampleSizesByVertexId: { http: 9, loop: 1 }, sourcedFromRunId: null, sampleArrayLengthsByLoopVertexId: {} }));
  post.mockReset();
  post.mockImplementation((_url, body) => {
    bodies.push(body as Body);
    return (body as Body).sampleSizesByVertexId.db === undefined
      ? Promise.reject(makeAxiosError(422, { message: 'sample data required', missingSampleVertexIds: ['db'] }))
      : Promise.resolve(axiosResponse(estimate(body as Body)));
  });
});

const show = async () => {
  renderWithProviders(<CostEstimateView orgId="o1" flowId="f1" flowData={flowData} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Provide sample data for: Orders');
};

describe('CostEstimateView, step by step', () => {
  it('offers a field for the size that svc asks for, and estimates with it (web-002-05, web-028-02)', async () => {
    await show();
    expect(field('sample-db')).toBeVisible();
    expect(field('sample-db')).toHaveValue('');
    expect(button('Re-estimate')).toBeDisabled();
    type('sample-db', '700');
    await again();
    expect(bodies[1]!.sampleSizesByVertexId).toEqual({ http: 9, loop: 1, db: 700 });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/per vertex/i)).toBeInTheDocument();
  });

  it('offers a size only for the steps for which svc reads it (web-028-03)', async () => {
    await show();
    type('sample-db', '700');
    await again();
    expect([...document.querySelectorAll('input[id^="sample-"]')].map((i) => i.id)).toEqual(['sample-db', 'sample-agent']);
  });

  it('estimates with a number as it is typed key by key, and not with one that is none', async () => {
    await show();
    await userEvent.type(field('sample-db'), '1e');
    expect(field('sample-db')).toHaveValue('1e');
    const before = bodies.length;
    fireEvent.click(button('Re-estimate'));
    expect(await screen.findByText('Enter a whole number of at least 0.')).toBeInTheDocument();
    expect(bodies).toHaveLength(before);
    await userEvent.type(field('sample-db'), '3');
    await again();
    expect(bodies.at(-1)!.sampleSizesByVertexId.db).toBe(1000);
  });

  it('keeps what was typed for the next estimate, and goes back to the values of svc (web-028-01)', async () => {
    await show();
    type('sample-db', '700');
    await again();
    type('loop-loop', '200');
    type('agent-agent', '7');
    await again();
    type('agent-agent', '8');
    await again();
    expect(bodies[3]).toMatchObject({ sampleSizesByVertexId: { db: 700 }, iterationsByLoopVertexId: { loop: 200 }, expectedIterationsByAgentVertexId: { agent: 8 } });
    expect(button('Re-estimate')).toBeDisabled();

    fireEvent.click(button('Reset to prefill'));
    expect(field('loop-loop')).toHaveValue('3');
    expect(field('agent-agent')).toHaveValue('5');
    expect(button('Re-estimate')).toBeEnabled(); // the estimate shown is still that of before
  });

  it('keeps the form and its values when an estimate fails, without the numbers of the one before (web-028-01)', async () => {
    await show();
    type('sample-db', '700');
    await again();
    type('loop-loop', '999999999');
    post.mockImplementationOnce((_url, body) => {
      bodies.push(body as Body);
      return Promise.reject(makeAxiosError(400, { message: 'too many' }));
    });
    await again();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not compute estimate.');
    expect(screen.queryByLabelText(/per vertex/i)).not.toBeInTheDocument();
    expect(field('loop-loop')).toHaveValue('999999999');
    await again(); // the same again
    expect(screen.getByLabelText(/per vertex/i)).toBeInTheDocument();
  });
});
