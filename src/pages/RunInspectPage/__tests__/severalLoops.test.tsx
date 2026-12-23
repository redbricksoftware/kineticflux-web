import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentType, ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { FlowRunVertexResultDTO } from '@kineticflux/shared-dto/runs/flowRunVertexResult.dto';
import { VertexResultStatusENUM } from '@kineticflux/shared-dto/enums/flowRunVertexResult.enum';
import { LoopIterationDrawer } from '../LoopIterationDrawer';
import { loopNameOfStep, namesOf } from '../loopNames';
import { RunInspectCanvas } from '../RunInspectCanvas';
import { dedupeVertexResults } from '../useRunSnapshot';

// jsdom measures nothing, so the real one draws no nodes.
vi.mock('@xyflow/react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ReactFlow: ({ nodes, nodeTypes }: { nodes: { id: string; type: string; data: object }[]; nodeTypes: Record<string, ComponentType<{ data: object }>> }) =>
    nodes.map((n) => {
      const Node = nodeTypes[n.type]!;
      return <Node key={n.id} data={n.data} />;
    }),
}));

const [A, B] = ['aaaaaaaa-1111-4111-8111-111111111111', 'bbbbbbbb-2222-4222-8222-222222222222'];
const [TAG_A, TAG_B] = ['Laaaaaaaaaaaa', 'Lbbbbbbbbbbbb'];

const row = (vertexId: string, loopVertexId: string, loopIterationPath: string, more: Partial<FlowRunVertexResultDTO> = {}) =>
  ({
    flowRunVertexResultId: `${vertexId}-${loopIterationPath}`,
    vertexId,
    componentId: `test.${vertexId}`,
    loopVertexId,
    loopIterationPath,
    iterationIndex: Number(loopIterationPath.split('.').at(-1)),
    iterationTotal: null,
    status: VertexResultStatusENUM.BUILT,
    eventSeq: '1',
    durationMs: null,
    error: null,
    ...more,
  }) as unknown as FlowRunVertexResultDTO;

const loop = (id: string, data: object = {}) => ({ id, type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'core.loop', ...data } });

/** "shared" runs in the bodies of A and B, "own" only in A. */
const rows = [
  ...['10', '2', '0'].flatMap((i) => [row('own', A, i), row('shared', A, `${TAG_A}.${i}`)]),
  row('shared', B, `${TAG_B}.0`),
];

describe('a step in the bodies of several loops', () => {
  it('keeps one row per loop and item', () => {
    expect(dedupeVertexResults(rows)).toHaveLength(rows.length);
  });

  it('puts the steps of one item together in the drawer, in the order of the items', () => {
    const onSelectVertex = vi.fn();
    render(<LoopIterationDrawer loopVertexId={A} displayName="A" nameOf={(id) => `test.${id}`} vertexResults={rows} onSelectVertex={onSelectVertex} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getAllByText(/^Iteration \d+ of 3$/).map((h) => h.textContent)).toEqual(['Iteration 1 of 3', 'Iteration 3 of 3', 'Iteration 11 of 3']);
    expect(screen.getAllByRole('button', { name: /^test\./ }).map((b) => b.textContent)).toEqual(Array(3).fill(['test.own', 'test.shared']).flat());
    // The whole path is what the page finds the row by.
    fireEvent.click(screen.getAllByRole('button', { name: 'test.shared' })[1]!);
    expect(onSelectVertex).toHaveBeenCalledWith({ vertexId: 'shared', iterationIndex: 2, loopIterationPath: `${TAG_A}.2` });
  });

  it('shows no tag beside the item of a nested loop', () => {
    render(<LoopIterationDrawer loopVertexId={A} displayName="A" nameOf={(id) => `test.${id}`} vertexResults={[row('shared', A, `${TAG_A}.0.0`), row('shared', A, `${TAG_A}.1.0`)]} onSelectVertex={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText('(path 0.0)')).toBeInTheDocument();
  });

  it('counts an item once on the canvas, and tells loops with the same name apart', () => {
    const flowSnapshot = { nodes: [loop(A), loop(B)], edges: [], viewport: { x: 0, y: 0, zoom: 1 } } as unknown as FlowGraph;
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    );
    render(<RunInspectCanvas flowSnapshot={flowSnapshot} vertexResults={rows} truncated={false} capped={false} onInspect={vi.fn()} />, { wrapper });
    const card = (name: RegExp) => within(screen.getByRole('button', { name }));
    expect(card(/^core\.loop \(aaaaaaaa\)/).getByText('3 iterations')).toBeInTheDocument();
    expect(card(/^core\.loop \(bbbbbbbb\)/).getByText('1 iterations')).toBeInTheDocument();
  });
});

describe('the names of loops', () => {
  const nodes = [loop(A, { label: 'Orders' }), loop(B)];
  const none = new Map<string, { displayName: string }>();

  it('are the label or component, with the id only when two are the same', () => {
    expect([...namesOf(nodes, [A, B], none)]).toEqual([[A, 'Orders'], [B, 'core.loop']]);
    expect([...namesOf([loop(A), loop(B)], [A, B], none).values()]).toEqual(['core.loop (aaaaaaaa)', 'core.loop (bbbbbbbb)']);
    expect(namesOf([loop(A), loop(B)], [A], none).get(A)).toBe('core.loop');
  });

  it('are as on the canvas: the label, or what the component is called (web-916-06)', () => {
    expect([...namesOf(nodes, [A, B], new Map([['core.loop', { displayName: 'Bucle' }]])).values()]).toEqual(['Orders', 'Bucle']);
  });

  it('are told for a step only when it has rows of more than one loop', () => {
    expect(loopNameOfStep(nodes, rows, rows.at(-1)!, none)).toBe('core.loop');
    expect(loopNameOfStep(nodes, rows, rows.find((r) => r.vertexId === 'shared')!, none)).toBe('Orders');
    expect(loopNameOfStep(nodes, rows, rows.find((r) => r.vertexId === 'own')!, none)).toBeUndefined();
  });
});
