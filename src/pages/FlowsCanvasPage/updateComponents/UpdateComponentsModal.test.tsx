import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as XyflowReact from '@xyflow/react';
import type { Edge } from '@xyflow/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { FlowComponentDriftReportDTO } from '@kineticflux/shared-dto/components/component-drift.dto';
import type { StepGraph, StepNode, StepUpgrade, UpgradeAnswers } from '@/api/flows/componentUpgrade';
import { server } from '@/mocks/server';
import { UpdateComponentsModal } from './UpdateComponentsModal';

const canvas = vi.hoisted(() => ({ nodes: [] as unknown[], edges: [] as unknown[] }));
vi.mock('@xyflow/react', async (importOriginal) => ({
  ...(await importOriginal<typeof XyflowReact>()),
  useReactFlow: () => ({
    getNodes: () => canvas.nodes, getEdges: () => canvas.edges,
    setNodes: (nodes: unknown[]) => { canvas.nodes = nodes; }, setEdges: (edges: unknown[]) => { canvas.edges = edges; },
  }),
}));
const manifests = vi.hoisted(() => new Map<string, object>());
vi.mock('@/hooks/useTranslatedManifests', () => ({ useTranslatedManifests: () => manifests }));
vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'org1' }));
// Its own gating, question and toast are covered by PublishButton.test.tsx.
vi.mock('../PublishButton', () => ({
  PublishButton: (p: Record<string, unknown>) => (
    <div data-testid="modal-publish-stub" data-dirty={String(p.dirty)} data-draft={String(p.draftVersionId)} data-published={String(p.publishedVersionId)} data-canpublish={String(p.canPublish)} />
  ),
}));
vi.mock('@/auth/authStore', () => {
  const state = { accessToken: 't', user: null, userPermissions: [], hasPermission: () => true };
  return { useAuthStore: Object.assign((select: (s: typeof state) => unknown) => select(state), { getState: () => state }) };
});

const NAMES: Record<string, string> = { 'pipedrive.pipedrive_create_deal': 'Create Deal', 'bigcommerce.create_product': 'Create Product', 'core.delay': 'Delay', 'test.mail': 'Send mail' };
const INPUTS: Record<string, object[]> = {
  'pipedrive.pipedrive_create_deal': [{ type: InputTypeENUM.STRING, name: 'value', displayName: 'Value' }],
  'bigcommerce.create_product': [{ type: InputTypeENUM.STRING, name: 'price', displayName: 'Price', required: true }, { type: InputTypeENUM.STRING, name: 'weight', displayName: 'Weight' }],
};
const node = (id: string, componentId: string, componentVersion: number | undefined, data: object = {}) => ({ id, type: 'component', position: { x: 0, y: 0 }, data: { componentId, componentVersion, ...data } }) as unknown as StepNode;
const report = (drift: object[] = [], published: object[] = []) => ({ draft: { flowVersionId: 'dv', computedAt: 'now', drift }, published: { flowVersionId: 'pv', computedAt: 'now', drift: published } }) as unknown as FlowComponentDriftReportDTO;

type Body = { graph: StepGraph; nodeIds?: string[] } & UpgradeAnswers;
type Answer = { graph: StepGraph; steps: StepUpgrade[] };
const step = (over: Partial<StepUpgrade>): StepUpgrade => ({ nodeId: 'v1', componentId: 'test.x', from: 1, to: 2, status: 'upgraded', changes: [], questions: [], outputs: [], paths: [], faults: [], entries: [], ...over });
/** The graph with the data of some steps replaced. */
const withData = (graph: StepGraph, data: Record<string, object>): StepGraph => ({ ...graph, nodes: graph.nodes.map((n) => (data[n.id] ? { ...n, data: { ...n.data, ...data[n.id] } } : n)) });

/** The recorded answer of the interface (migrators-api.md, section 3), for whichever steps are asked for. */
function example({ graph, nodeIds, decisions }: Body): Answer {
  const old = (id: string, live: number) => graph.nodes.some((n) => n.id === id && n.data.componentVersion !== live) && (nodeIds?.includes(id) ?? true);
  const steps: StepUpgrade[] = [];
  let next = graph;
  if (old('deal', 4)) {
    steps.push({
      nodeId: 'deal', componentId: 'pipedrive.pipedrive_create_deal', from: 3, to: 4, status: 'upgraded',
      changes: [{ kind: 'changed', input: 'value', old: 1000, new: '1000' }], questions: [], outputs: [], paths: [], faults: [],
      entries: [{ version: 4, breaking: true, upgrade: 'auto', summary: 'Value takes decimals.', details: '…', releasedAt: '2026-12-23' }] as never,
    });
    next = withData(next, { deal: { value: '1000', componentVersion: 4 } });
  }
  if (old('product', 3)) {
    const price = decisions['product']?.['price'];
    const value = price && 'value' in price ? price.value : undefined;
    const weight = { kind: 'changed', input: 'weight', old: 3, new: '3' } as const;
    steps.push({
      nodeId: 'product', componentId: 'bigcommerce.create_product', from: 1, to: 3, status: price ? 'upgraded' : 'decide',
      changes: price ? [weight, { kind: 'changed', input: 'price', old: 1999, new: value }] : [weight],
      questions: price ? [] : [{ input: 'price', about: 'value', old: 1999, proposed: '19.99', reason: 'The old field asked for cents, but the shop took the number as whole units of its currency.' }],
      outputs: [], paths: [], faults: [], entries: [{ version: 2, breaking: true, upgrade: 'decide', summary: 'Prices are decimals.', releasedAt: '2026-08-02' }] as never,
    });
    if (price) next = withData(next, { product: { price: value, weight: '3', componentVersion: 3 } });
  }
  if (old('wait', 4)) {
    steps.push({
      nodeId: 'wait', componentId: 'core.delay', from: 1, to: 4, status: 'upgraded', changes: [], questions: [],
      outputs: [{ from: 'data', to: 'passthrough', wires: 1, references: [{ nodeId: 'mail', input: 'body' }] }], paths: [], faults: [],
      entries: [{ version: 2, breaking: true, upgrade: 'auto', summary: 'The output has another name.', releasedAt: '2026-06-04' }] as never,
    });
    next = withData(next, { wait: { componentVersion: 4 }, mail: { body: '{{wait.passthrough}}' } });
    next = { ...next, edges: next.edges.map((e) => (e.source === 'wait' ? { ...e, sourceHandle: 'passthrough' } : e)) };
  }
  return { graph: next, steps };
}

const asked: Body[] = [];
const onUpgraded = vi.fn();
const onClose = vi.fn();
let svc: (body: Body) => Answer | Response;

function open({ report: r = report() }: { report?: FlowComponentDriftReportDTO } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/flows/f1']}>
        <Routes><Route path="/flows/:id" element={<UpdateComponentsModal report={r} dirty={false} onClose={onClose} onUpgraded={onUpgraded} />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const dataOf = (id: string) => (canvas.nodes as StepNode[]).find((n) => n.id === id)!.data;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const rows = () => within(screen.getByRole('listbox')).getAllByRole('button');
const idle = () => waitFor(() => expect(screen.getByRole('listbox').parentElement).toHaveAttribute('aria-busy', 'false'));

beforeEach(() => {
  vi.clearAllMocks();
  asked.length = 0;
  svc = example;
  manifests.clear();
  for (const [componentId, displayName] of Object.entries(NAMES)) manifests.set(componentId, { componentId, displayName, name: componentId, inputs: INPUTS[componentId] ?? [], outputs: [], changelog: [] });
  canvas.nodes = [
    node('deal', 'pipedrive.pipedrive_create_deal', 3, { value: 1000 }), node('product', 'bigcommerce.create_product', 1, { price: 1999, weight: 3 }),
    node('wait', 'core.delay', 1), node('mail', 'test.mail', 1, { body: '{{wait.data}}' }),
  ];
  canvas.edges = [{ id: 'e1', source: 'wait', sourceHandle: 'data', target: 'mail', targetHandle: 'to' }] satisfies Edge[];
  server.use(
    http.post('*/organizations/org1/flows/f1/component-upgrade', async ({ request }) => {
      const body = (await request.json()) as Body;
      asked.push(body);
      const answer = svc(body);
      return answer instanceof Response ? answer : HttpResponse.json(answer);
    }),
    http.get('*/organizations/org1/secret-refs*', () => HttpResponse.json([])),
  );
});

describe('UpdateComponentsModal', () => {
  // The toolbar that opens it is inside a transformed element, which would otherwise hold a fixed one.
  it('is drawn in document.body, not inside the element that opens it', () => {
    const { container } = open();
    expect(screen.getByRole('dialog', { name: /update components/i })).toBeInTheDocument();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it.each(['Cancel', 'Close'])('%s closes it', (name) => {
    open();
    fireEvent.click(button(name));
    expect(onClose).toHaveBeenCalled();
  });

  it('says when everything is up to date, and offers only Done', async () => {
    svc = ({ graph }) => ({ graph, steps: [] });
    open();
    expect(await screen.findByText(/all components up to date/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /update all/i })).toBeNull();
    fireEvent.click(button(/done/i));
    expect(onClose).toHaveBeenCalled();
  });

  it('says that svc could not be asked, and asks again', async () => {
    svc = () => HttpResponse.json({}, { status: 500 });
    open();
    expect(await screen.findByText('Could not check what the update would change.')).toBeInTheDocument();
    expect(button('Update all')).toBeDisabled();
    svc = example;
    fireEvent.click(button('Retry'));
    expect(await screen.findByRole('listbox')).toBeInTheDocument();
  });

  it('shows the old and the new value and every entry of the changelog, and changes nothing yet', async () => {
    const entries = [{ version: 4, breaking: false, summary: 'Faster.', releasedAt: '2026-12-23' }];
    open({ report: report([{ vertexId: 'deal', componentId: 'pipedrive.pipedrive_create_deal', stampedVersion: 3, liveVersion: 4, hasBreaking: true, entries }]) });
    const changes = await screen.findByRole('region', { name: 'What changes' });
    expect(changes).toHaveTextContent(/Value\s*Before\s*1000\s*After\s*1000/);
    expect(screen.getByText('Faster.')).toBeInTheDocument();
    expect(rows().map((r) => r.textContent)).toEqual(['Create Dealv3 → v4', 'Create Productv1 → v3needs input', 'Delayv1 → v4']);
    expect(dataOf('deal')).toMatchObject({ value: 1000, componentVersion: 3 });
    expect(onUpgraded).not.toHaveBeenCalled();
  });

  it('"Update all" takes the steps that are ready, with the wires and fields that read them, and undo takes all of it back', async () => {
    const [nodes, edges] = [canvas.nodes, canvas.edges];
    open();
    await screen.findByRole('listbox');
    expect(screen.getByText(/leaves out 1 step/)).toBeInTheDocument();
    fireEvent.click(rows()[2]!);
    expect(screen.getByRole('region', { name: 'Outputs with a new name' })).toHaveTextContent('data is now passthrough. 1 wire follows. Also changed in: Send mail: body.');

    fireEvent.click(button('Update all'));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(asked.at(-2)!.nodeIds).toEqual(['deal', 'wait']);
    expect(dataOf('deal')).toMatchObject({ value: '1000', componentVersion: 4 });
    expect(dataOf('mail')).toMatchObject({ body: '{{wait.passthrough}}', componentVersion: 1 });
    expect(dataOf('product')).toMatchObject({ price: 1999, componentVersion: 1 });
    expect(canvas.edges).toEqual([expect.objectContaining({ sourceHandle: 'passthrough' })]);
    expect(onUpgraded).toHaveBeenCalledTimes(1);

    await idle();
    fireEvent.click(button('Undo last update'));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(canvas).toEqual({ nodes, edges });
    expect(screen.queryByRole('button', { name: 'Undo last update' })).toBeNull();
  });

  it('asks what svc cannot know, with its proposal, and updates the step with the answer', async () => {
    open();
    await screen.findByRole('listbox');
    fireEvent.click(rows()[1]!);
    const question = screen.getByRole('region', { name: 'Price' });
    expect(question).toHaveTextContent(/asked for cents/);
    expect(within(question).getByText('1999')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update this step' })).toBeNull();
    const field = within(question).getByRole('textbox');
    expect(field).toHaveValue('19.99');
    fireEvent.change(field, { target: { value: '20.50' } });
    fireEvent.click(within(question).getByRole('button', { name: 'Use this value' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Update this step' }));
    await waitFor(() => expect(dataOf('product')).toMatchObject({ price: '20.50', weight: '3', componentVersion: 3 }));
    expect(asked.at(-1)!.decisions).toEqual({ product: { price: { value: '20.50' } } });
    expect(dataOf('deal')).toMatchObject({ componentVersion: 3 });
  });

  it('lets the person keep the old value, and change the answer', async () => {
    open();
    await screen.findByRole('listbox');
    fireEvent.click(rows()[1]!);
    fireEvent.click(button('Keep the old value'));
    await screen.findByRole('button', { name: 'Update this step' });
    expect(asked.at(-1)!.decisions).toEqual({ product: { price: { value: 1999 } } });
    await idle();
    fireEvent.click(button('Change my answers'));
    expect(await screen.findByRole('button', { name: 'Use this value' })).toBeInTheDocument();
  });

  it.each([
    ['missing', 'price', 'Leave it empty for now', true],
    ['wire', 'price', 'Keep the wire as it is', true],
    ['wire', 'gone', /move the wire on the canvas/, false],
    ['output', 'gone', /move the wire on the canvas/, false],
  ] as const)('about a %s (%s) says: %s', async (about, input, offered, isButton) => {
    svc = ({ graph }) => ({ graph, steps: [step({ nodeId: 'product', componentId: 'bigcommerce.create_product', status: 'review', questions: [{ input, about, reason: 'Why.' }] })] });
    open();
    await screen.findByText('Why.');
    if (!isButton) {
      expect(screen.getByText(offered)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^(Keep|Leave|Use)/ })).toBeNull();
      return;
    }
    fireEvent.click(button(offered));
    await waitFor(() => expect(asked.at(-1)!.decisions).toEqual({ product: { [input]: { keep: true } } }));
  });

  it('asks whether the fields that read all of an output may get its new content', async () => {
    svc = ({ graph, decisions }) => ({ graph, steps: [step({ nodeId: 'wait', componentId: 'core.delay', ...(decisions['wait'] ? {} : { status: 'decide', questions: [{ input: 'raw', about: 'shape', reason: 'It is one level up.', readers: [{ nodeId: 'mail', input: 'body' }] }] }) })] });
    // A field of the step may have the name of the output: it is not the one that is asked about.
    manifests.set('core.delay', { componentId: 'core.delay', displayName: 'Delay', inputs: [{ type: InputTypeENUM.STRING, name: 'raw', displayName: 'Raw field' }], outputs: [{ name: 'raw', displayName: 'Raw event' }], changelog: [] });
    open();
    const question = await screen.findByRole('region', { name: 'Raw event' });
    expect(question).toHaveTextContent(/It is one level up\..*Send mail: body read all of this output/);
    fireEvent.click(within(question).getByRole('button', { name: 'Give them the new content' }));
    expect(await screen.findByRole('button', { name: 'Update this step' })).toBeInTheDocument();
    expect(asked.at(-1)!.decisions).toEqual({ wait: { raw: { keep: true } } });
  });

  it('asks whether the value of a field that is gone may go, without showing it', async () => {
    canvas.nodes = [node('v1', 'test.x', 1, { login: 'kX9' })];
    const change = { kind: 'removed', input: 'login', secret: true } as const;
    svc = ({ graph, decisions }) => ({ graph, steps: [step({ changes: [change], ...(decisions['v1'] ? {} : { status: 'review', questions: [{ input: 'login', about: 'gone', reason: 'No field any more.', secret: true }] }) })] });
    open();
    const question = await screen.findByRole('region', { name: 'login' });
    expect(question).not.toHaveTextContent('kX9');
    // Once, not among the lost values as well.
    expect(screen.queryByRole('note', { name: /removes these values/i })).toBeNull();
    fireEvent.click(within(question).getByRole('button', { name: /^Show: / }));
    expect(question).toHaveTextContent('kX9');
    fireEvent.click(within(question).getByRole('button', { name: 'Let this value go' }));
    expect(await screen.findByRole('button', { name: 'Update without these values' })).toBeInTheDocument();
    expect(asked.at(-1)!.decisions).toEqual({ v1: { login: { keep: true } } });
  });

  it('names the fields that read an output which is gone, beside a question about a field of the same name', async () => {
    svc = ({ graph }) => ({ graph, steps: [step({ status: 'review', questions: [{ input: 'page', about: 'missing', reason: 'Required.' }, { input: 'page', about: 'output', reason: 'No output.', readers: [{ nodeId: 'mail', input: 'body' }] }] })] });
    open();
    const [, output] = await screen.findAllByRole('region', { name: 'page' });
    expect(output).toHaveTextContent('These fields still read it: Send mail: body.');
    expect(within(output!).queryByRole('button')).toBeNull();
  });

  it('does not offer to keep a secret that was typed into the step', async () => {
    canvas.nodes = [node('product', 'bigcommerce.create_product', 1, { price: 'typed' })];
    svc = ({ graph }) => ({ graph, steps: [step({ nodeId: 'product', componentId: 'bigcommerce.create_product', status: 'decide', questions: [{ input: 'price', about: 'value', reason: 'A stored secret now.', secret: true }] })] });
    open();
    const question = await screen.findByRole('region', { name: 'Price' });
    expect(within(question).queryByRole('button', { name: 'Keep the old value' })).toBeNull();
    expect(within(question).getByRole('button', { name: 'Use this value' })).toBeDisabled();
  });

  it('says that a step cannot be updated also when svc does not say at which version', async () => {
    svc = ({ graph }) => ({ graph, steps: [step({ status: 'failed' })] });
    open();
    expect(await screen.findByText(/nested too deep/)).toBeInTheDocument();
  });

  it('says so when svc asks something that this page does not know', async () => {
    svc = ({ graph }) => ({ graph, steps: [step({ status: 'decide', questions: [{ input: 'a', about: 'later' as never, reason: 'Why.' }] })] });
    open();
    expect(await screen.findByText(/does not know this question yet/)).toBeInTheDocument();
  });

  it('names the fields whose references move below an output, and what did not fit before either', async () => {
    const references = [{ nodeId: 'mail', input: 'body' }];
    svc = ({ graph }) => ({ graph, steps: [step({ paths: [{ from: ['raw', 'raw', null, 'id'], to: ['raw', null, 'id'], references }, { from: ['raw', 'x'], to: ['raw', 'y'], references: [] }], faults: [{ input: 'zz', about: 'output', reason: 'No output zz.', readers: references }, { input: 'zz', about: 'missing', reason: 'Zz is required.' }] })] });
    open();
    const moved = await screen.findByRole('region', { name: 'Values with a new place in the outputs' });
    expect(within(moved).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['raw.raw.*.id is now raw.*.id. Also changed in: Send mail: body.']);
    const faults = screen.getByRole('note', { name: 'What did not fit before either' });
    expect(within(faults).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['No output zz. Read by: Send mail: body.', 'Zz is required.']);
    expect(button('Update this step')).toBeEnabled();
  });

  it('asks how old a step without a version is', async () => {
    canvas.nodes = [node('deal', 'pipedrive.pipedrive_create_deal', undefined, { value: 1 })];
    svc = ({ graph, unstamped }) => ({ graph, steps: [step({ nodeId: 'deal', componentId: 'pipedrive.pipedrive_create_deal', from: null, to: 4, status: unstamped['deal'] ? 'upgraded' : 'unstamped' })] });
    open();
    expect(await screen.findByText('When was it made?')).toBeInTheDocument();
    expect(button('Update all')).toBeDisabled();
    fireEvent.click(button('Long ago, with v1'));
    await screen.findByRole('button', { name: 'Update this step' });
    expect(asked.at(-1)!.unstamped).toEqual({ deal: 'first' });
  });

  it.each([
    ['newer', /open it again in a few minutes/],
    ['failed', /The change to v2 fails/],
  ] as const)('a step that is %s is named and stays', async (status, words) => {
    svc = ({ graph }) => ({ graph, steps: [step({ nodeId: 'deal', status, failedAt: 2 })] });
    open();
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(button('Update all')).toBeDisabled();
  });

  it('updates nothing when a step changed while svc was asked, or when svc fails', async () => {
    open();
    await screen.findByRole('listbox');
    svc = (body) => {
      if (body.nodeIds) canvas.nodes = (canvas.nodes as StepNode[]).map((n) => (n.id === 'deal' ? node('deal', n.data.componentId, 3, { value: 7 }) : n));
      return example(body);
    };
    fireEvent.click(button('Update this step'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/changed in the meantime/);
    expect(dataOf('deal')).toMatchObject({ value: 7, componentVersion: 3 });

    await idle();
    svc = () => HttpResponse.json({}, { status: 500 });
    fireEvent.click(button('Update this step'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Nothing was changed/));
    expect(onUpgraded).not.toHaveBeenCalled();
  });

  it('says of a breaking entry without a declaration that nothing is changed for it', async () => {
    svc = ({ graph }) => ({ graph, steps: [step({ nodeId: 'deal', entries: [{ version: 2, breaking: true, summary: 'Reads other quotes.', releasedAt: '2026-01-01' }] })] });
    open();
    expect(await screen.findByText(/Nothing in your step is changed for this/)).toBeInTheDocument();
  });

  describe('what a step loses (D132)', () => {
    /** As svc says it: values under the name of a credential are left out. */
    async function losing(data: Record<string, unknown>, secret: string[] = []) {
      canvas.nodes = [node('v1', 'test.x', 1, data)];
      svc = ({ graph }) => ({ graph, steps: [step({ changes: Object.keys(data).map((input) => ({ kind: 'removed', input, ...(secret.includes(input) ? { secret: true as const } : { old: data[input] }) })) })] });
      open();
      return screen.findByRole('note', { name: /removes these values/i });
    }

    it('is shown whole before the update, without empty fields, and "Update all" says so', async () => {
      const lost = await losing({ amount: 1999, headers: { a: 1 }, note: ' ', long: 'x'.repeat(400) });
      // A field that is gone may have been one for a secret, whatever its name: the page no longer knows.
      expect(lost).not.toHaveTextContent(/1999|"a"|xxx/);
      for (const show of within(lost).getAllByRole('button', { name: /^Show: / })) fireEvent.click(show);
      expect(lost).toHaveTextContent(/amount\s*1999/);
      expect(lost).toHaveTextContent(/headers\s*\{ "a": 1 \}/);
      expect(lost).toHaveTextContent('x'.repeat(400));
      expect(lost).not.toHaveTextContent('note');
      expect(rows()[0]).toHaveTextContent('loses values');
      expect(screen.getByText(/removes values from 1 step/)).toBeInTheDocument();
      expect(button('Update without these values')).toBeEnabled();
    });

    it('may be a secret: dots until somebody wants to see it, and copied whole either way, also when svc left it out', async () => {
      const user = userEvent.setup();
      manifests.set('test.x', { componentId: 'test.x', displayName: 'X', inputs: INPUTS['pipedrive.pipedrive_create_deal'], outputs: [], changelog: [] });
      const headers = { Authorization: 'Bearer zq1', Accept: 'x'.repeat(900) };
      const lost = await losing({ headers, plain: 'kX9', value: 'Your order' }, ['plain']);
      expect(lost).toHaveTextContent('Your order');
      expect(lost).not.toHaveTextContent(/zq1|kX9/);
      await user.click(within(lost).getByRole('button', { name: 'Copy to clipboard: headers' }));
      expect(JSON.parse(await navigator.clipboard.readText())).toEqual(headers);
      expect(within(lost).getByRole('button', { name: 'Copied: headers' })).toBeInTheDocument();
      expect(within(lost).getByRole('button', { name: 'Copy to clipboard: Value' })).toBeInTheDocument();
      const show = within(lost).getByRole('button', { name: 'Show: plain' });
      await user.click(show);
      expect(lost).toHaveTextContent('kX9');
      await user.click(show);
      expect(lost).not.toHaveTextContent('kX9');
      expect(within(lost).queryByRole('button', { name: 'Show: Value' })).toBeNull();
    });

    it('names a saved secret; any other id may have been typed, and can be shown and copied', async () => {
      const [known, unknown, other] = [1, 2, 3].map((n) => `0b5f6f0e-6f0a-4a55-8f0e-2f7a5b1d9c3${n}`);
      server.use(http.get('*/secret-refs*', () => HttpResponse.json([{ secretRefId: known, name: 'Shop key' }])));
      const lost = await losing({ login: known, apiToken: unknown, folderId: other });
      expect(await screen.findByText('the saved secret “Shop key”')).toBeInTheDocument();
      expect(lost).not.toHaveTextContent(new RegExp(`${known}|${unknown}|${other}`));
      expect(within(lost).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Show: apiToken', 'Copy to clipboard: apiToken', 'Show: folderId', 'Copy to clipboard: folderId']);
    });
  });

  it('shows the running (published) breaking callout + Publish only when published has a breaking row', () => {
    const report = {
      draft: { flowVersionId: 'dv', computedAt: 'now', drift: [] },
      published: { flowVersionId: 'pv', computedAt: 'now', drift: [
        { vertexId: 'v1', componentId: 'test.x', stampedVersion: 1, liveVersion: 2, hasBreaking: true,
          entries: [{ version: 2, breaking: true, summary: 'x breaking', releasedAt: '2026-05-15' }] },
      ] },
    };
    open({ report });
    expect(screen.getByText(/running.*missing a breaking/i)).toBeInTheDocument();
    // The Publish action is the gated shared PublishButton, wired with the
    // report's version ids + FLOW_PUBLISH permission (not a raw mutateAsync).
    const pub = screen.getByTestId('modal-publish-stub');
    expect(pub).toHaveAttribute('data-draft', 'dv');
    expect(pub).toHaveAttribute('data-published', 'pv');
    expect(pub).toHaveAttribute('data-canpublish', 'true');
  });

  it('shows upgrade-first guidance (not the Publish button) when the draft is still behind', () => {
    const breakingRow = {
      vertexId: 'v1', componentId: 'test.x', stampedVersion: 1, liveVersion: 2, hasBreaking: true,
      entries: [{ version: 2, breaking: true, summary: 'x breaking', releasedAt: '2026-05-15' }],
    };
    const report = {
      draft: { flowVersionId: 'dv', computedAt: 'now', drift: [breakingRow] },
      published: { flowVersionId: 'pv', computedAt: 'now', drift: [breakingRow] },
    };
    open({ report });
    expect(screen.getByText(/update the steps above/i)).toBeInTheDocument();
    expect(screen.queryByTestId('modal-publish-stub')).toBeNull();
  });

  it('shows post-update guidance after updating all steps', async () => {
    canvas.nodes = [node('deal', 'pipedrive.pipedrive_create_deal', 3, { value: 1000 })];
    open();
    await screen.findByRole('listbox');
    fireEvent.click(button('Update all'));
    expect(await screen.findByText('Updated. Save and publish to use it.')).toBeInTheDocument();
  });

  it.each([
    [1, '1 component behind on the running version.'],
    [2, '2 components behind on the running version.'],
  ])('uses singular/plural for %i published component(s) behind', (count, expected) => {
    const published = Array.from({ length: count }, (_, idx) => ({
      vertexId: `v${idx}`,
      componentId: 'test.x',
      stampedVersion: 1,
      liveVersion: 2,
      hasBreaking: false,
      entries: [],
    }));
    open({ report: report([], published) });
    expect(screen.getByText(expected)).toBeInTheDocument();
  });
});
