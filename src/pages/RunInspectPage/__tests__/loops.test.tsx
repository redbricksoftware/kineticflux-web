import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactFlowProvider } from '@xyflow/react';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { VertexResultStatusENUM as S } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { LoopIterationDrawer } from '../LoopIterationDrawer';
import { RunInspectCanvas } from '../RunInspectCanvas';

interface Graph {
  nodes: { id: string; type: string; data: object }[];
  edges: { id: string; source: string; target: string }[];
  nodeTypes: Record<string, ComponentType<{ id: string; data: object }>>;
}
let graph: Graph;
// jsdom measures nothing, so the real one draws no nodes.
vi.mock('@xyflow/react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Handle: ({ id, type }: { id: string; type: string }) => <i data-testid={`${type}:${id}`} />,
  ReactFlow: (props: Graph) => {
    graph = props;
    return props.nodes.map((n) => {
      const Node = props.nodeTypes[n.type]!;
      return <div key={n.id} data-testid={`node:${n.id}`}><Node id={n.id} data={n.data} /></div>;
    });
  },
}));
vi.mock('@/hooks/useTranslatedManifests', () => ({
  useTranslatedManifests: () => new Map(),
  useTranslatedManifest: (id: string) => ({
    name: id, displayName: id, category: 'LOGIC', inputs: [{ name: 'in' }], outputs: id === 'core.loop' ? [{ name: 'item' }, { name: 'done' }] : [{ name: 'out' }],
  }),
}));

const row = (vertexId: string, path: string | null, more: Partial<FlowRunVertexResultDTO> = {}) =>
  ({
    flowRunVertexResultId: `${vertexId}-${path}`,
    vertexId,
    componentId: `test.${vertexId}`,
    loopVertexId: path === null ? null : 'loop',
    loopIterationPath: path,
    iterationIndex: path === null ? null : Number(path.split('.').at(-1)),
    iterationTotal: path === null ? null : 2,
    status: S.BUILT,
    eventSeq: '1',
    durationMs: null,
    error: null,
    ...more,
  }) as unknown as FlowRunVertexResultDTO;

const node = (id: string, componentId = `test.${id}`) => ({ id, type: 'component', position: { x: 0, y: 0 }, data: { componentId } });
const flowSnapshot = {
  nodes: [node('before'), node('loop', 'core.loop'), node('body'), node('after')],
  edges: [
    { id: 'e1', source: 'before', target: 'loop', targetHandle: 'in' },
    { id: 'e2', source: 'loop', target: 'body', sourceHandle: 'item' },
    { id: 'e3', source: 'loop', target: 'after', sourceHandle: 'done' },
  ],
  viewport: { x: 0, y: 0, zoom: 1 },
} as unknown as FlowGraph;

const onInspect = vi.fn();
const canvas = (vertexResults: FlowRunVertexResultDTO[], capped = false) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ReactFlowProvider>
          <RunInspectCanvas flowSnapshot={flowSnapshot} vertexResults={vertexResults} truncated={false} capped={capped} onInspect={onInspect} />
        </ReactFlowProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
const own = (status = S.BUILT) => row('loop', null, { status });
const both = [row('body', '0'), row('body', '1')];

beforeEach(() => onInspect.mockClear());

describe('the card of a loop', () => {
  it.each([
    ['all passed', [own(), ...both], 'All passed'],
    ['one failed', [own(), row('body', '0'), row('body', '1', { status: S.FAILED })], '1 failed'],
    ['one took too long', [own(), row('body', '0'), row('body', '1', { status: S.TIMED_OUT })], '1 failed'],
    ['one was cancelled', [own(), row('body', '0'), row('body', '1', { status: S.CANCELLED })], 'Cancelled'],
    ['one never ended (web-064-01, web-054-04)', [own(), row('body', '0'), row('body', '1', { status: S.BUILDING })], 'Not all results are known'],
    ['one is not there (web-064-04)', [own(), row('body', '0')], 'Not all results are known'],
    ['only the loop itself failed (web-064-03)', [own(S.FAILED), ...both], 'Failed'],
    ['the loop itself never ended', [own(S.BUILDING), ...both], 'Not all results are known'],
  ])('%s', (_, rows, text) => {
    canvas(rows);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('does not say that all passed when svc did not send all rows (web-064-04)', () => {
    canvas([own(), ...both], true);
    expect(screen.queryByText('All passed')).not.toBeInTheDocument();
  });

  it('counts the items of all passes of a nested loop, however many each had (web-054-03, web-064-02)', () => {
    canvas([...['0.0', '0.1', '0.2'].map((p) => row('body', p, { iterationTotal: 3 })), row('body', '1.0', { iterationTotal: 2 }), row('body', '1.1', { iterationTotal: 2 })]);
    expect(screen.getByText('5 iterations')).toBeInTheDocument();
    expect(screen.getByText('All passed')).toBeInTheDocument();
  });

  it('stands in the place of the loop step, with its edges (web-064-03)', () => {
    canvas([own(), ...both]);
    expect(graph.nodes.map((n) => n.id).sort()).toEqual(['after', 'before', 'loop']);
    expect(graph.edges.map((e) => e.id)).toEqual(['e1', 'e3']);
    const card = screen.getByTestId('node:loop');
    for (const handle of ['target:in', 'source:item', 'source:done']) expect(card).toContainElement(screen.getAllByTestId(handle).find((h) => card.contains(h))!);
    fireEvent.click(screen.getByRole('button', { name: /Click to inspect iterations/ }));
    expect(onInspect).toHaveBeenCalledWith('loop');
  });
});

describe('a loop in another loop (web-916-06)', () => {
  const nested = (edges: object[]) => {
    const innerRows = ['0.0', '0.1'].map((p) => row('step', p, { loopVertexId: 'inner' }));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <RunInspectCanvas
            flowSnapshot={{ nodes: [node('loop', 'core.loop'), node('body'), node('inner', 'core.loop'), node('step'), node('after')], edges, viewport: { x: 0, y: 0, zoom: 1 } } as unknown as FlowGraph}
            vertexResults={[own(), row('body', '0'), row('inner', '0'), ...innerRows]}
            truncated={false}
            capped={false}
            onInspect={onInspect}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    return graph.edges.map(({ source, target, ...e }) => ({ source, target, ...e })).filter((e) => e.source === 'loop');
  };
  const toAfter = { id: 'done', source: 'loop', target: 'after', sourceHandle: 'done' };

  it('keeps the line between the two', () => {
    const line = { id: 'a', source: 'loop', target: 'inner', sourceHandle: 'item', targetHandle: 'in' };
    expect(nested([line, toAfter, { id: 'b', source: 'inner', target: 'step', sourceHandle: 'item' }])).toEqual([line, toAfter]);
  });

  it('has a line although steps that are not shown are between the two', () => {
    const lines = nested([{ id: 'a', source: 'loop', target: 'body', sourceHandle: 'item' }, { id: 'b', source: 'body', target: 'inner', targetHandle: 'in' }, toAfter]);
    expect(lines).toEqual([toAfter, { id: 'loop:loop:inner', source: 'loop', target: 'inner', sourceHandle: 'item', targetHandle: 'in' }]);
  });
});

describe('the drawer of a loop', () => {
  const onSelectVertex = vi.fn();
  const drawer = (vertexResults: FlowRunVertexResultDTO[]) =>
    render(<LoopIterationDrawer loopVertexId="loop" displayName="Orders" nameOf={(id) => `test.${id}`} vertexResults={vertexResults} onSelectVertex={onSelectVertex} onClose={vi.fn()} />);

  it('opens the result of the loop itself (web-064-03)', () => {
    drawer([own(), ...both]);
    fireEvent.click(screen.getByRole('button', { name: 'Result of the loop itself' }));
    expect(onSelectVertex).toHaveBeenCalledWith({ vertexId: 'loop', iterationIndex: null, loopIterationPath: null });
  });

  it('goes through the items in their order, also after the tenth', () => {
    drawer(['10', '9', '2'].map((p) => row('body', p, { iterationTotal: 11 })));
    const seen = [];
    for (let i = 0; i < 3; i += 1) {
      seen.push(screen.getByText(/^Iteration \d+ of 11$/).textContent);
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    }
    expect(seen).toEqual(['Iteration 3 of 11', 'Iteration 10 of 11', 'Iteration 11 of 11']);
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('keeps the items of a nested loop apart, and counts all of them', () => {
    drawer(['0.0', '0.1', '1.0', '1.1'].map((p) => row('body', p)));
    expect(screen.getByText('4 iterations')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getAllByText(/^\(path/).map((h) => h.textContent)).toEqual(['(path 0.0)', '(path 0.1)', '(path 1.0)', '(path 1.1)']);
  });

  it('groups rows without a path by their index', () => {
    drawer([0, 1].flatMap((i) => ['a', 'b'].map((v) => row(v, String(i), { loopIterationPath: null }))));
    expect(screen.getAllByRole('button', { name: /^test\./ })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Iteration 2 of 2')).toBeInTheDocument();
  });
});
