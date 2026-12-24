import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as XyFlow from '@xyflow/react';
import type { ReactFlowInstance, ReactFlowProps } from '@xyflow/react';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { getFlow } from '@/api/flows';
import { hasUnsavedWork } from '@/lib/unsavedWork';
import { useAlertStore } from '@/stores/alertStore';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { usePublishFailedContext } from '../publishFailedContext';
import { FlowsCanvasPage } from '../FlowsCanvasPage';

// The page with the real xyflow, for what depends on the order in which it reports things.
const rf = vi.hoisted(() => ({ current: null as ReactFlowInstance | null }));
vi.mock('@xyflow/react', async (importOriginal) => {
  const actual = await importOriginal<typeof XyFlow>();
  return {
    ...actual,
    ReactFlow: (props: ReactFlowProps) => <actual.ReactFlow {...props} nodeTypes={{ component: PlainNode }} onInit={(i) => { rf.current = i; props.onInit?.(i); }} />,
  };
});
function PlainNode({ id }: { id: string }) {
  return <div>{`node ${id}${usePublishFailedContext().isFailed(id) ? ' failed' : ''}`}</div>;
}

vi.mock('@/api/flows', () => ({ getFlow: vi.fn() }));
const toolbar = vi.hoisted(() => ({ publishFailed: (_ids: string[]) => {} }));
vi.mock('../toolbar/pill/CanvasToolbarPill', () => ({
  CanvasToolbarPill: (p: { onPublishFailed: (ids: string[]) => void }) => { toolbar.publishFailed = p.onPublishFailed; return null; },
}));
vi.mock('../Palette/Palette', () => ({ Palette: () => null }));
vi.mock('@/modals/SaveAsTemplateModal', () => ({ SaveAsTemplateModal: () => null }));
const guard = vi.hoisted(() => ({ active: false }));
vi.mock('@/hooks/useUnsavedChangesGuard', () => ({ useUnsavedChangesGuard: (active: boolean) => { guard.active = active; } }));
const save = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
vi.mock('@/api/flows/useUpdateFlow', () => ({ useUpdateFlow: () => save }));
const auth = vi.hoisted(() => ({ canEdit: true }));
vi.mock('@/auth/authStore', () => {
  const state = { accessToken: 't', user: null, userPermissions: [{ organizationId: 'o', permissions: [] }], hasPermission: (_: string, p: string) => p === 'FLOW_READ' || auth.canEdit };
  const useAuthStore = <T,>(select: (s: typeof state) => T) => select(state);
  useAuthStore.getState = () => state;
  return { useAuthStore };
});
const manifests = vi.hoisted(() => ({ data: [] as unknown[] }));
vi.mock('@/hooks/useComponentManifests', () => ({
  useComponentManifests: () => manifests,
  useManifests: () => new Map(),
  useManifest: () => undefined,
}));
manifests.data = [
  { componentId: 'x.step', vendor: 'x', name: 'step', displayName: 'Step', inputs: [{ type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' }, { type: InputTypeENUM.DATA, name: 'query', displayName: 'Query' }, { type: InputTypeENUM.INTEGER, name: 'limit', displayName: 'Limit' }], outputs: [] },
  { componentId: 'generic.flow_input_trigger', vendor: 'generic', name: 'flow_input_trigger', displayName: 'Flow Input', inputs: [], outputs: [] },
  { componentId: 'core.flow_return', vendor: 'core', name: 'flow_return', displayName: 'Flow Return', inputs: [], outputs: [] },
  { componentId: 'core.loop', vendor: 'core', name: 'loop', displayName: 'Loop', inputs: [], outputs: [] },
  { componentId: 'core.loop-end', vendor: 'core', name: 'loop-end', displayName: 'Loop End', inputs: [], outputs: [] },
];

const node = (id: string, data: object, more = {}) => ({ id, type: 'component', position: { x: 0, y: 0 }, data, ...more });
const nodes = [
  node('loop', { componentId: 'core.loop', endVertexId: 'end' }),
  node('body', { componentId: 'x.step' }),
  node('end', { componentId: 'core.loop-end', loopId: 'loop' }),
];
const edges = [
  { id: 'e1', source: 'loop', sourceHandle: 'item', target: 'body', targetHandle: 'url' },
  { id: 'e2', source: 'body', sourceHandle: 'out', target: 'end', targetHandle: 'in' },
];

async function open(graph: { nodes: object[]; edges: object[] } = { nodes, edges }, flow = {}) {
  vi.mocked(getFlow).mockResolvedValue({
    flowId: 'f', organizationId: 'o', name: 'F', isActive: true, draftVersionId: 'v1', publishedVersionId: null, isLocked: false, lockedByUserId: null, lockedAt: null,
    draftVersion: { flowVersionId: 'v1', versionNumber: 1, data: { ...graph, viewport: { x: 0, y: 0, zoom: 1 } } }, ...flow,
  } as never);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/flows/f']}>
        <Routes><Route path="/flows/:id" element={<FlowsCanvasPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText(new RegExp(`node ${(graph.nodes[0] as { id: string }).id}`));
  await waitFor(() => expect(rf.current).not.toBeNull());
}
const ids = () => ({ nodes: rf.current!.getNodes().map((n) => n.id), edges: rf.current!.getEdges().map((e) => e.id) });
const typeUrl = (value: string) => fireEvent.change(screen.getByTestId('node-editor-panel').querySelector('[data-input-name="url"] input')!, { target: { value } });
const pressSave = (init = {}) => fireEvent.keyDown(document, { key: 's', metaKey: true, ...init });

beforeEach(() => {
  auth.canEdit = true;
  rf.current = null;
  save.mutateAsync.mockReset().mockResolvedValue({ draftVersionId: 'v2' });
  useAlertStore.setState({ alerts: [] });
});
afterEach(() => useComponentAssistStore.getState().close());

describe('deleting one half of a loop', () => {
  it.each([['loop'], ['end']])('takes the other half with it, after a question (%s)', async (id) => {
    await open();
    act(() => void rf.current!.deleteElements({ nodes: [{ id }] }));
    fireEvent.click(await screen.findByRole('button', { name: /^Delete/ }));
    await waitFor(() => expect(ids()).toEqual({ nodes: ['body'], edges: [] }));
    expect(guard.active).toBe(true);
  });

  it('changes nothing when the answer is no, the edges neither', async () => {
    await open();
    act(() => void rf.current!.deleteElements({ nodes: [{ id: 'loop' }] }));
    fireEvent.click(await screen.findByRole('button', { name: /Cancel/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(ids()).toEqual({ nodes: ['loop', 'body', 'end'], edges: ['e1', 'e2'] });
    expect(guard.active).toBe(false);
  });

  it('asks nothing about another step', async () => {
    await open();
    act(() => void rf.current!.deleteElements({ nodes: [{ id: 'body' }] }));
    await waitFor(() => expect(ids()).toEqual({ nodes: ['loop', 'end'], edges: [] }));
  });
});

const selected = { nodes: [node('n1', { componentId: 'x.step', url: 'a' }, { selected: true })], edges: [] };

const fieldOf = (name: string) => screen.getByTestId('node-editor-panel').querySelector<HTMLInputElement>(`[data-input-name="${name}"] :is(input, textarea)`)!;
const type = (name: string, value: string) => fireEvent.input(fieldOf(name), { target: { value } });

describe('a field that does not say a value (web-924-05)', () => {
  const withQuery = { nodes: [node('n1', { componentId: 'x.step', query: { limit: 10 } }, { selected: true })], edges: [] };

  it.each([
    ['half of an object, from an empty field', ['', '{"limit":25,"next":']],
    ['a number that goes on', ['12', '12.']],
    ['a number that is none', ['12', '12a']],
  ])('refuses the save, says so at the field, and stores no older value for it: %s', async (_what, texts) => {
    await open(withQuery);
    fieldOf('query').focus();
    for (const text of texts) type('query', text);
    pressSave();
    expect(await within(screen.getByTestId('node-editor-panel')).findByRole('alert')).toHaveTextContent(/JSON/);
    expect(useAlertStore.getState().alerts.map((a) => a.title)).toEqual([expect.stringMatching(/Not saved/)]);
    expect(save.mutateAsync).not.toHaveBeenCalled();
    expect(guard.active).toBe(true);
    expect(fieldOf('query')).toHaveValue(texts.at(-1));
    expect(hasUnsavedWork()).toBe(true);

    type('query', '{"limit":25}');
    pressSave();
    await waitFor(() => expect(save.mutateAsync).toHaveBeenCalledTimes(1));
    expect(save.mutateAsync.mock.calls[0]![0]).toMatchObject({ data: { nodes: [{ data: { query: { limit: 25 } } }] } });
  });

  it('refuses one for text in a field for a number', async () => {
    await open(withQuery);
    await userEvent.clear(fieldOf('limit'));
    await userEvent.type(fieldOf('limit'), '-');
    act(() => pressSave());
    expect(await screen.findByText('Enter a whole number.')).toBeInTheDocument();
    expect(save.mutateAsync).not.toHaveBeenCalled();
    await userEvent.type(fieldOf('limit'), '5');
    act(() => pressSave());
    await waitFor(() => expect(save.mutateAsync).toHaveBeenCalledTimes(1));
    expect(save.mutateAsync.mock.calls[0]![0]).toMatchObject({ data: { nodes: [{ data: { limit: -5 } }] } });
  });

  it('keeps the number from before when another step is chosen over half a number (web-931-01)', async () => {
    await open({ nodes: [node('n1', { componentId: 'x.step', limit: 7 }, { selected: true }), node('n2', { componentId: 'x.step' })], edges: [] });
    await userEvent.clear(fieldOf('limit'));
    await userEvent.type(fieldOf('limit'), '4-');
    act(() => rf.current!.setNodes((all) => all.map((n) => ({ ...n, selected: n.id === 'n2' }))));
    await waitFor(() => expect(fieldOf('limit')).toHaveValue(''));
    expect(rf.current!.getNode('n1')!.data).toMatchObject({ limit: 7 });
  });

  it('keeps the number that was saved last when another step is chosen over half a number (web-932-01)', async () => {
    await open({ nodes: [node('n1', { componentId: 'x.step', limit: 7 }, { selected: true }), node('n2', { componentId: 'x.step' })], edges: [] });
    await userEvent.clear(fieldOf('limit'));
    await userEvent.type(fieldOf('limit'), '8');
    pressSave();
    await waitFor(() => expect(guard.active).toBe(false));
    await userEvent.type(fieldOf('limit'), '{Backspace}9-');
    act(() => rf.current!.setNodes((all) => all.map((n) => ({ ...n, selected: n.id === 'n2' }))));
    await waitFor(() => expect(fieldOf('limit')).toHaveValue(''));
    expect(rf.current!.getNode('n1')!.data).toMatchObject({ limit: 8 });
  });

  it('holds nothing after a save because the page writes the saved value in its own way', async () => {
    await open(withQuery);
    fieldOf('query').focus();
    type('query', '{"a":2}');
    pressSave();
    await waitFor(() => expect(guard.active).toBe(false));
    fireEvent.blur(fieldOf('query'));
    expect(fieldOf('query')).toHaveValue('{\n  "a": 2\n}');
    await waitFor(() => expect(hasUnsavedWork()).toBe(false), { timeout: 3000 });
  });
});

describe('saving', () => {
  it('keeps an edit made on the way as unsaved', async () => {
    await open(selected);
    let done!: (v: unknown) => void;
    save.mutateAsync.mockImplementationOnce(() => new Promise((r) => { done = r; }));
    typeUrl('b');
    pressSave();
    typeUrl('bc');
    await act(async () => { done({ draftVersionId: 'v2' }); await Promise.resolve(); });
    expect(guard.active).toBe(true);
    pressSave();
    await waitFor(() => expect(guard.active).toBe(false));
    expect(save.mutateAsync).toHaveBeenLastCalledWith(expect.objectContaining({ expectedVersionId: 'v2' }));
  });

  it('leaves a step without a version without one: 1 would be a guess that an update reads as true (runner-161-03)', async () => {
    await open({ nodes: [node('n1', { componentId: 'x.step', url: 'a' }, { selected: true }), node('n2', { componentId: 'x.step', componentVersion: 3 })], edges: [] });
    typeUrl('b');
    pressSave();
    await waitFor(() => expect(save.mutateAsync).toHaveBeenCalled());
    const { data } = (save.mutateAsync.mock.calls[0] as [{ data: { nodes: Array<{ data: object }> } }])[0];
    expect(data.nodes.map((n) => n.data)).toEqual([{ componentId: 'x.step', url: 'b' }, { componentId: 'x.step', componentVersion: 3 }]);
  });

  it('sends one save for two presses, and none for a key that is held', async () => {
    await open(selected);
    let done!: (v: unknown) => void;
    save.mutateAsync.mockImplementationOnce(() => new Promise((r) => { done = r; }));
    typeUrl('b');
    pressSave();
    pressSave();
    pressSave({ repeat: true });
    await act(async () => { done({ draftVersionId: 'v2' }); await Promise.resolve(); });
    await waitFor(() => expect(guard.active).toBe(false));
    expect(save.mutateAsync).toHaveBeenCalledTimes(1);
  });

  it('lets the second press save what was typed after the first', async () => {
    await open(selected);
    let done!: (v: unknown) => void;
    save.mutateAsync.mockImplementationOnce(() => new Promise((r) => { done = r; }));
    typeUrl('b');
    pressSave();
    typeUrl('bc');
    pressSave();
    await act(async () => { done({ draftVersionId: 'v2' }); await Promise.resolve(); });
    await waitFor(() => expect(save.mutateAsync).toHaveBeenCalledTimes(2));
    expect(save.mutateAsync.mock.calls[1]![0]).toMatchObject({ expectedVersionId: 'v2', data: { nodes: [{ data: { url: 'bc' } }] } });
  });
});

describe('the side panel', () => {
  it('opens for a step of a flow that one may only read, and takes no change', async () => {
    auth.canEdit = false;
    await open({ nodes: [{ ...selected.nodes[0], selected: false }], edges: [] });
    expect(screen.queryByTestId('node-editor-panel')).toBeNull();
    fireEvent.click(screen.getByText('node n1'));
    const panel = await screen.findByTestId('node-editor-panel');
    expect(panel.querySelector('[data-input-name="url"] input')).toBeDisabled();
    act(() => void rf.current!.deleteElements({ nodes: [{ id: 'n1' }] }));
    await act(() => Promise.resolve());
    expect(ids().nodes).toEqual(['n1']);
  });

  it('counts as an edit by the user: a proposal of Assist leaves the field alone', async () => {
    await open(selected);
    act(() => useComponentAssistStore.getState().open('n1'));
    typeUrl('mine');
    expect([...useComponentAssistStore.getState().userEditedFields]).toEqual(['url']);
  });

  it('takes the mark of a refused publish off the step that is edited', async () => {
    await open(selected);
    act(() => toolbar.publishFailed(['n1']));
    expect(await screen.findByText('node n1 failed')).toBeInTheDocument();
    typeUrl('mine');
    expect(await screen.findByText('node n1')).toBeInTheDocument();
  });
});

it('edges follow a field of the interface to its new name, and go with a removed one (web-036-05)', async () => {
  const field = (name: string) => ({ name, type: 'STRING', required: false });
  await open({
    nodes: [
      node('in', { componentId: 'generic.flow_input_trigger', __inputs: [field('user'), field('other')], __outputs: [field('sum')] }, { selected: true }),
      node('step', { componentId: 'x.step' }),
      node('out', { componentId: 'core.flow_return', __fields: [field('sum')] }),
    ],
    edges: [
      { id: 'u', source: 'in', sourceHandle: 'user', target: 'step', targetHandle: 'url' },
      { id: 'o', source: 'in', sourceHandle: 'other', target: 'out', targetHandle: 'sum' },
      { id: 's', source: 'step', sourceHandle: 'user', target: 'out', targetHandle: 'sum' },
    ],
  });
  const names = screen.getAllByTestId('flow-io-name-0');
  fireEvent.change(names[0]!, { target: { value: 'person' } });
  fireEvent.change(names[1]!, { target: { value: 'total' } });
  await waitFor(() => expect(rf.current!.getEdges().map((e) => [e.id, e.sourceHandle, e.targetHandle])).toEqual([
    ['u', 'person', 'url'], ['o', 'other', 'total'], ['s', 'user', 'total'],
  ]));
  expect(rf.current!.getNode('out')!.data['__fields']).toEqual([field('total')]);
  fireEvent.click(screen.getAllByTestId('flow-io-remove-0')[0]!);
  await waitFor(() => expect(ids().edges).toEqual(['o', 's']));
  fireEvent.click(screen.getAllByTestId('flow-io-remove-0')[1]!);
  await waitFor(() => expect(ids().edges).toEqual([]));
});
