import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactFlowProvider } from '@xyflow/react';
import type * as XyflowReact from '@xyflow/react';
import type * as ReactRouter from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { FlowComponentDriftDTO, FlowComponentDriftRow } from '@kineticflux/shared-dto/components/component-drift.dto';
import { client } from '@/api/client';
import { UpdateComponentsModal } from './UpdateComponentsModal';

const manifestX: ComponentManifestDTO = {
  componentId: 'test.x',
  vendor: 'test',
  name: 'x',
  displayName: 'Test X',
  description: '',
  icon: '',
  category: ComponentCategoryENUM.LOGIC,
  kind: ComponentKindENUM.ACTION,
  version: 2,
  changelog: [],
  inputs: [],
  outputs: [],
};

const manifestY: ComponentManifestDTO = {
  componentId: 'test.y',
  vendor: 'test',
  name: 'y',
  displayName: 'Test Y',
  description: '',
  icon: '',
  category: ComponentCategoryENUM.LOGIC,
  kind: ComponentKindENUM.ACTION,
  version: 2,
  changelog: [],
  inputs: [],
  outputs: [],
};

vi.mock('@/api/client', () => ({ client: { get: vi.fn(() => Promise.resolve({ data: [] })) } }));
vi.mock('@/hooks/useTranslatedManifests', () => ({
  useTranslatedManifests: () => new Map([['test.x', manifestX], ['test.y', manifestY]]),
}));

const setNodesMock = vi.fn();

vi.mock('@xyflow/react', async () => {
  const actual = await vi.importActual<typeof XyflowReact>('@xyflow/react');
  return {
    ...actual,
    useReactFlow: () => ({
      getEdges: () => [],
      getNodes: () => [
        {
          id: 'v1',
          type: 'component',
          position: { x: 0, y: 0 },
          data: { componentId: 'test.x', componentVersion: 1 },
        },
        {
          id: 'v2',
          type: 'component',
          position: { x: 100, y: 0 },
          data: { componentId: 'test.y', componentVersion: 1 },
        },
      ],
      setNodes: setNodesMock,
    }),
  };
});

vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'org1' }));
vi.mock('@/api/flows/usePublishFlow', () => ({
  usePublishFlow: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof ReactRouter>('react-router');
  return { ...actual, useParams: () => ({ id: 'f1' }) };
});
// Stub the shared PublishButton to capture the props the modal wires (its own
// gating/confirm/toast behavior is covered by PublishButton.test.tsx).
vi.mock('../PublishButton', () => ({
  PublishButton: (p: Record<string, unknown>) => (
    <div
      data-testid="modal-publish-stub"
      data-dirty={String(p.dirty)}
      data-draft={String(p.draftVersionId)}
      data-published={String(p.publishedVersionId)}
      data-canpublish={String(p.canPublish)}
    />
  ),
}));
vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: { hasPermission: (o: string, p: string) => boolean }) => unknown) =>
    sel({ hasPermission: () => true }),
}));

const drift: FlowComponentDriftDTO = {
  flowVersionId: 'fv',
  computedAt: 'now',
  drift: [
    {
      vertexId: 'v1',
      componentId: 'test.x',
      stampedVersion: 1,
      liveVersion: 2,
      hasBreaking: false,
      entries: [
        { version: 2, breaking: false, summary: 'added retries', releasedAt: '2026-05-15' },
      ],
    },
  ],
};

// Two-vertex drift for testing next-selection fix (finding #2).
const driftTwo: FlowComponentDriftDTO = {
  flowVersionId: 'fv',
  computedAt: 'now',
  drift: [
    {
      vertexId: 'v1',
      componentId: 'test.x',
      stampedVersion: 1,
      liveVersion: 2,
      hasBreaking: false,
      entries: [{ version: 2, breaking: false, summary: 'x update', releasedAt: '2026-05-15' }],
    },
    {
      vertexId: 'v2',
      componentId: 'test.y',
      stampedVersion: 1,
      liveVersion: 2,
      hasBreaking: false,
      entries: [{ version: 2, breaking: false, summary: 'y update', releasedAt: '2026-05-15' }],
    },
  ],
};

const emptyPublished: FlowComponentDriftDTO = {
  flowVersionId: 'pv',
  computedAt: 'now',
  drift: [],
};

function wrap() {
  const qc = new QueryClient();
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <ReactFlowProvider>{children}</ReactFlowProvider>
    </QueryClientProvider>
  );
}

describe('UpdateComponentsModal', () => {
  // Regression test for the modal-cutoff bug: the toolbar that opens this
  // modal sits inside a `-translate-x-1/2` wrapper (FlowsCanvasPage.tsx). A
  // CSS transform on an ancestor makes it the containing block for
  // `position: fixed`, which previously re-anchored the hand-rolled overlay
  // against the tiny toolbar pill instead of the viewport. Catalyst's Dialog
  // portals to document.body, escaping any such ancestor.
  it('renders via portal to document.body (escapes a transformed toolbar ancestor)', () => {
    const { container } = render(
      <div style={{ transform: 'translateX(-50%)' }} data-testid="toolbar-wrapper">
        <UpdateComponentsModal
          report={{ draft: drift, published: emptyPublished }}
          onClose={() => {}}
        />
      </div>,
      { wrapper: wrap() },
    );
    const modal = screen.getByRole('dialog', { name: /update components/i });
    expect(modal).toBeInTheDocument();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.contains(modal)).toBe(true);
  });

  it('renders the drift row and the changelog detail', () => {
    render(
      <UpdateComponentsModal
        report={{ draft: drift, published: emptyPublished }}
        onClose={() => {}}
      />,
      { wrapper: wrap() },
    );
    expect(screen.getByRole('dialog', { name: /update components/i })).toBeInTheDocument();
    expect(screen.getAllByText(/v1 → v2/).length).toBeGreaterThan(0);
    expect(screen.getByText(/added retries/)).toBeInTheDocument();
  });

  it('calls onClose on Cancel', () => {
    const onClose = vi.fn();
    render(
      <UpdateComponentsModal
        report={{ draft: drift, published: emptyPublished }}
        onClose={onClose}
      />,
      { wrapper: wrap() },
    );
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onClose on the close (X) button', () => {
    const onClose = vi.fn();
    render(
      <UpdateComponentsModal
        report={{ draft: drift, published: emptyPublished }}
        onClose={onClose}
      />,
      { wrapper: wrap() },
    );
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows "all up to date" when drift is empty', () => {
    render(
      <UpdateComponentsModal
        report={{ draft: { ...drift, drift: [] }, published: emptyPublished }}
        onClose={() => {}}
      />,
      { wrapper: wrap() },
    );
    expect(screen.getByText(/all components up to date/i)).toBeInTheDocument();
  });

  it('shows an enabled Done button (not Upgrade all) when up to date, and Done closes', () => {
    const onClose = vi.fn();
    render(
      <UpdateComponentsModal
        report={{ draft: { ...drift, drift: [] }, published: emptyPublished }}
        onClose={onClose}
      />,
      { wrapper: wrap() },
    );
    expect(screen.queryByRole('button', { name: /upgrade all/i })).toBeNull();
    const done = screen.getByRole('button', { name: /^done$/i });
    expect(done).toBeEnabled();
    fireEvent.click(done);
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onUpgraded when upgrading a vertex', () => {
    const onUpgraded = vi.fn();
    render(
      <UpdateComponentsModal
        report={{ draft: drift, published: emptyPublished }}
        onClose={() => {}}
        onUpgraded={onUpgraded}
      />,
      { wrapper: wrap() },
    );
    fireEvent.click(screen.getByRole('button', { name: /upgrade this vertex/i }));
    expect(onUpgraded).toHaveBeenCalled();
  });

  // Finding #2: next-selection is computed from the freshly-filtered list, not
  // the stale `remaining` closure, so the detail pane switches to the correct
  // next item.
  it('auto-selects the next item (Test Y) after upgrading Test X', async () => {
    render(
      <UpdateComponentsModal
        report={{ draft: driftTwo, published: emptyPublished }}
        onClose={() => {}}
      />,
      { wrapper: wrap() },
    );
    // v1 (Test X) is selected initially — verify the heading shows it.
    expect(screen.getByRole('heading', { level: 3, name: /Test X/i })).toBeInTheDocument();

    // Upgrade v1.
    fireEvent.click(screen.getByRole('button', { name: /upgrade this vertex/i }));

    // After upgrading v1, the detail pane should switch to v2 (Test Y).
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 3, name: /Test Y/i })).toBeInTheDocument(),
    );
  });

  // web-048-02: Retry On Fail and the error branch were lost without a word.
  it.each([
    ['one step', /upgrade this vertex/i, ['v1']],
    ['all steps', /upgrade all/i, ['v1', 'v2']],
  ])('keeps the error policy when updating %s', async (_what, button, upgraded) => {
    const errorPolicy = { retryOnFail: true, maxTries: 5, onError: 'continue' };
    const step = (id: string, componentId: string) => ({
      id,
      type: 'component',
      position: { x: 0, y: 0 },
      data: { componentId, componentVersion: 1, errorPolicy },
    });
    let nodes = [step('v1', 'test.x'), step('v2', 'test.y')];
    const xyflowModule = await import('@xyflow/react');
    const spy = vi.spyOn(xyflowModule, 'useReactFlow').mockReturnValue({
      getNodes: () => nodes, getEdges: () => [],
      setNodes: (change: (n: typeof nodes) => typeof nodes) => {
        nodes = change(nodes);
      },
    } as unknown as ReturnType<typeof xyflowModule.useReactFlow>);
    try {
      render(<UpdateComponentsModal report={{ draft: driftTwo, published: emptyPublished }} onClose={() => {}} />, {
        wrapper: wrap(),
      });
      fireEvent.click(screen.getByRole('button', { name: button }));
      expect(nodes.filter((n) => n.data.componentVersion === 2).map((n) => n.id)).toEqual(upgraded);
      for (const n of nodes) expect(n.data.errorPolicy).toEqual(errorPolicy);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      spy.mockRestore();
    }
  });

  // web-048-02: a step whose manifest the browser does not have cannot be
  // upgraded, and must not be reported as up to date.
  it.each([
    ['one step', /upgrade this vertex/i],
    ['all steps', /upgrade all/i],
  ])('says which step was skipped when its component is missing in the browser (%s)', (_what, button) => {
    const onUpgraded = vi.fn();
    const [stepX, stepY] = driftTwo.drift as [FlowComponentDriftRow, FlowComponentDriftRow];
    const report: FlowComponentDriftDTO = { ...driftTwo, drift: [{ ...stepY, componentId: 'test.gone' }] };
    const both = /all/.test(String(button));
    if (both) report.drift.push(stepX);
    render(<UpdateComponentsModal report={{ draft: report, published: emptyPublished }} onClose={() => {}} onUpgraded={onUpgraded} />, {
      wrapper: wrap(),
    });
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect(screen.queryByText(/all components up to date/i)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be upgraded.*test\.gone/i);
    expect(screen.getAllByRole('button', { name: /v1 → v2/ })).toHaveLength(1);
    expect(onUpgraded).toHaveBeenCalledTimes(both ? 1 : 0);
  });

  // web-27-F4: test name claimed "shows upgrade notice when input is dropped" but the
  // mock node had no extra inputs so applyUpgrade never dropped anything — it only
  // asserted "all up to date" (opposite of the test name). Fixed: the node carries
  // an old_field absent from manifestX, so applyUpgrade drops it and the UpgradeNotice
  // role="alert" must render.
  it('shows an upgrade notice (role=alert) listing the dropped input after upgrade', async () => {
    const driftWithDropped: FlowComponentDriftDTO = {
      flowVersionId: 'fv',
      computedAt: 'now',
      drift: [
        {
          vertexId: 'v1',
          componentId: 'test.x',
          stampedVersion: 1,
          liveVersion: 2,
          hasBreaking: true,
          entries: [{ version: 2, breaking: true, summary: 'removed old_field', releasedAt: '2026-05-15' }],
        },
      ],
    };

    // Override the xyflow mock so v1's data carries old_field — a key absent from
    // manifestX.inputs (which is empty). applyUpgrade will drop it and populate
    // droppedInputs, triggering the UpgradeNotice banner.
    const { useReactFlow: originalUseReactFlow } = await vi.importActual<typeof XyflowReact>('@xyflow/react');
    void originalUseReactFlow; // referenced to avoid unused-import lint
    vi.mocked(setNodesMock).mockClear();

    // We must provide getNodes that returns v1 with the extra field. Reach into the
    // module-level mock via a module-local override for this test's render.
    const getNodesWithOldField = () => [
      {
        id: 'v1',
        type: 'component',
        position: { x: 0, y: 0 },
        data: { componentId: 'test.x', componentVersion: 1, old_field: 'stale value' },
      },
    ];

    // Re-mock useReactFlow for this test only (module-level mock still applies to
    // other tests because vi.mock is hoisted; we spy on the specific call here).
    const xyflowModule = await import('@xyflow/react');
    const useReactFlowSpy = vi.spyOn(xyflowModule, 'useReactFlow').mockReturnValue({
      getNodes: getNodesWithOldField, getEdges: () => [],
      setNodes: setNodesMock,
    } as unknown as ReturnType<typeof xyflowModule.useReactFlow>);

    render(
      <UpdateComponentsModal
        report={{ draft: driftWithDropped, published: emptyPublished }}
        onClose={() => {}}
      />,
      { wrapper: wrap() },
    );

    // Upgrade v1 — applyUpgrade will find old_field absent from manifestX and drop it.
    fireEvent.click(screen.getByRole('button', { name: /upgrade without these values/i }));

    // The UpgradeNotice role="alert" must appear and list the dropped input.
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByText('old_field')).toBeInTheDocument();

    useReactFlowSpy.mockRestore();
  });

  // D122: what is lost was only named afterwards, without its value.
  it('shows what a step would lose before the update, and "Upgrade all" leaves that step out', async () => {
    const step = (id: string, componentId: string, extra: object) => ({ id, type: 'component', position: { x: 0, y: 0 }, data: { componentId, componentVersion: 1, ...extra } });
    let nodes = [step('v1', 'test.x', { amount: 1999, headers: { a: 1 }, apiToken: 'kX9qLmZ2p', note: ' ', long: 'x'.repeat(400) }), step('v2', 'test.y', { old: '' })];
    const xyflowModule = await import('@xyflow/react');
    const spy = vi.spyOn(xyflowModule, 'useReactFlow').mockReturnValue({
      getNodes: () => nodes, getEdges: () => [],
      setNodes: (change: (n: typeof nodes) => typeof nodes) => {
        nodes = change(nodes);
      },
    } as unknown as ReturnType<typeof xyflowModule.useReactFlow>);
    try {
      render(<UpdateComponentsModal report={{ draft: driftTwo, published: emptyPublished }} onClose={() => {}} />, { wrapper: wrap() });
      const lost = screen.getByRole('note', { name: /removes these values/i });
      expect(lost).toHaveTextContent(/amount\s*1999/);
      expect(lost).toHaveTextContent(/headers\s*\{ "a": 1 \}/);
      expect(lost).toHaveTextContent('x'.repeat(400)); // whole: when it is gone, it can be read nowhere else
      expect(lost).toHaveTextContent(/apiToken\s*•+/);
      expect(lost).not.toHaveTextContent(/kX9qLmZ2p|note/);
      expect(nodes[0]!.data.componentVersion).toBe(1);
      expect(screen.getByText(/1 step would lose values/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /upgrade all/i }));
      expect(nodes.map((n) => n.data.componentVersion)).toEqual([1, 2]);
      expect(nodes[0]!.data).toMatchObject({ amount: 1999 });
      expect(screen.getByRole('button', { name: /upgrade all/i })).toBeDisabled();

      fireEvent.click(screen.getByRole('button', { name: /upgrade without these values/i }));
      expect(nodes[0]!.data).toEqual({ componentId: 'test.x', componentVersion: 2 });
    } finally {
      spy.mockRestore();
    }
  });

  describe('with a step of one\'s own', () => {
    async function openWith(inputs: object[], data: object, edges: object[] = []) {
      const xyflowModule = await import('@xyflow/react');
      vi.spyOn(xyflowModule, 'useReactFlow').mockReturnValue({
        getNodes: () => [{ id: 'v1', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'test.x', componentVersion: 1, ...data } }],
        getEdges: () => edges,
        setNodes: setNodesMock,
      } as unknown as ReturnType<typeof xyflowModule.useReactFlow>);
      manifestX.inputs = inputs as never;
      return render(<UpdateComponentsModal report={{ draft: drift, published: emptyPublished }} onClose={() => {}} />, { wrapper: wrap() });
    }
    afterEach(() => {
      vi.restoreAllMocks();
      manifestX.inputs = [];
    });

    const lostNote = () => screen.getByRole('note', { name: /removes these values/i });

    it('a value that may be a secret is hidden until somebody wants to see it, and is copied whole either way', async () => {
      const user = userEvent.setup();
      const headers = { Authorization: 'Bearer zq1', Accept: 'x'.repeat(900) };
      await openWith([], { headers, subject: 'Your order' });
      expect(lostNote()).toHaveTextContent('Your order');
      expect(lostNote()).toHaveTextContent('••••••••');
      expect(lostNote()).toHaveTextContent('This may hold a secret. Copy takes the whole value, as it is.');
      expect(lostNote()).not.toHaveTextContent('zq1');

      await user.click(within(lostNote()).getByRole('button', { name: 'Copy to clipboard: headers' }));
      expect(JSON.parse(await navigator.clipboard.readText())).toEqual(headers);
      expect(lostNote()).not.toHaveTextContent('zq1');
      // "Copied" is said of this value only.
      expect(within(lostNote()).getByRole('button', { name: 'Copied: headers' })).toBeInTheDocument();
      expect(within(lostNote()).getByRole('button', { name: 'Copy to clipboard: subject' })).toBeInTheDocument();

      const show = within(lostNote()).getByRole('button', { name: 'Show: headers' });
      expect(show).toHaveAttribute('aria-pressed', 'false');
      await user.click(show);
      expect(show).toHaveAttribute('aria-pressed', 'true');
      expect(lostNote()).toHaveTextContent('Bearer zq1');
      await user.click(show);
      expect(lostNote()).not.toHaveTextContent('zq1');
      expect(within(lostNote()).queryByRole('button', { name: 'Show: subject' })).not.toBeInTheDocument();
    });

    it('hides a text that the new version keeps as a secret, whatever its name', async () => {
      await openWith([{ name: 'note', type: InputTypeENUM.SECRET, displayName: 'Note', required: true }], { note: 'hunter' });
      expect(lostNote()).toHaveTextContent('••••••••');
      expect(lostNote()).not.toHaveTextContent('hunter');
      expect(screen.getByRole('note', { name: /needs these inputs/i })).toHaveTextContent('Note');
    });

    it('names a saved secret; any other id may have been typed, and can be shown and copied', async () => {
      const [known, unknown, other] = [1, 2, 3].map((n) => `0b5f6f0e-6f0a-4a55-8f0e-2f7a5b1d9c3${n}`);
      vi.mocked(client.get).mockResolvedValue({ data: [{ secretRefId: known, name: 'Shop key' }] });
      await openWith([], { login: known, apiToken: unknown, folderId: other });
      expect(await screen.findByText('the saved secret “Shop key”')).toBeInTheDocument();
      expect(lostNote()).toHaveTextContent(other!);
      expect(lostNote()).not.toHaveTextContent(new RegExp(`${known}|${unknown}`));
      expect(within(lostNote()).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Show: apiToken', 'Copy to clipboard: apiToken', 'Copy to clipboard: folderId']);
      fireEvent.click(within(lostNote()).getByRole('button', { name: 'Show: apiToken' }));
      expect(lostNote()).toHaveTextContent(unknown!);
    });

    it('keeps the id of a secret while the list of secrets is not there yet, and asks for none without an id', async () => {
      const inputs = [{ name: 'login', type: InputTypeENUM.SECRET, required: true, displayName: 'The login' }];
      vi.mocked(client.get).mockClear().mockReturnValue(new Promise(() => {}));
      const { unmount } = await openWith(inputs, { login: 'typed' });
      expect(client.get).not.toHaveBeenCalled();
      unmount();
      await openWith(inputs, { login: '0b5f6f0e-6f0a-4a55-8f0e-2f7a5b1d9c31' });
      expect(client.get).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: /upgrade all/i })).toBeEnabled();
      expect(screen.queryByRole('note')).not.toBeInTheDocument();
    });

    it('does not carry on an id that is no saved secret into an input that wants one', async () => {
      const typed = '0b5f6f0e-6f0a-4a55-8f0e-2f7a5b1d9c31';
      vi.mocked(client.get).mockResolvedValue({ data: [] });
      await openWith([{ name: 'login', type: InputTypeENUM.SECRET, required: true, displayName: 'The login' }], { login: typed });
      expect(await screen.findByRole('button', { name: 'Show: The login' })).toBeInTheDocument();
      expect(lostNote()).not.toHaveTextContent(typed);
      expect(screen.getByRole('button', { name: /upgrade all/i })).toBeDisabled();
    });

    it('starts anew for another step with an input of the same name: neither copied nor shown', async () => {
      const user = userEvent.setup();
      const xyflowModule = await import('@xyflow/react');
      const step = (id: string, componentId: string, password: string) => ({ id, type: 'component', position: { x: 0, y: 0 }, data: { componentId, componentVersion: 1, password } });
      vi.spyOn(xyflowModule, 'useReactFlow').mockReturnValue({ getNodes: () => [step('v1', 'test.x', 'zq1'), step('v2', 'test.y', 'zq2')], getEdges: () => [], setNodes: setNodesMock } as unknown as ReturnType<typeof xyflowModule.useReactFlow>);
      render(<UpdateComponentsModal report={{ draft: driftTwo, published: emptyPublished }} onClose={() => {}} />, { wrapper: wrap() });
      await user.click(within(lostNote()).getByRole('button', { name: 'Show: password' }));
      await user.click(within(lostNote()).getByRole('button', { name: 'Copy to clipboard: password' }));
      await user.click(within(screen.getByRole('listbox')).getAllByRole('button')[1]!);
      expect(within(lostNote()).getByRole('button', { name: 'Show: password' })).toHaveAttribute('aria-pressed', 'false');
      expect(within(lostNote()).getByRole('button', { name: 'Copy to clipboard: password' })).toBeInTheDocument();
      expect(lostNote()).not.toHaveTextContent('zq2');
    });

    it('does not ask, after the update either, for what a wire supplies', async () => {
      const inputs = [{ name: 'body', type: InputTypeENUM.STRING, required: true, displayName: 'The body' }];
      await openWith(inputs, {}, [{ id: 'e', source: 's', target: 'v1', targetHandle: 'body' }]);
      fireEvent.click(screen.getByRole('button', { name: /upgrade this vertex/i }));
      expect(screen.getByText(/all components up to date/i)).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('a choice that is no longer offered is named, and "Upgrade all" leaves the step out', async () => {
      await openWith([{ name: 'mode', type: InputTypeENUM.DROPDOWN, displayName: 'Mode', options: ['a'] }], { mode: 'gone' });
      expect(screen.getByRole('note', { name: /removes these values/i })).toHaveTextContent(/Mode\s*gone/);
      expect(screen.getByRole('button', { name: /upgrade all/i })).toBeDisabled();
    });

    it('names before the update what the new version needs, unless a wire supplies it', async () => {
      const inputs = ['subject', 'body'].map((name) => ({ name, type: InputTypeENUM.STRING, required: true, displayName: `The ${name}` }));
      await openWith(inputs, {}, [{ id: 'e', source: 's', target: 'v1', targetHandle: 'body' }]);
      const needed = screen.getByRole('note', { name: /needs these inputs/i });
      expect(within(needed).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['The subject']);
      expect(within(screen.getByRole('listbox')).getByRole('button')).toHaveTextContent(/needs input/);
      expect(screen.getByRole('button', { name: /upgrade all/i })).toBeEnabled();
    });
  });

  it('shows the running (published) breaking callout + Publish only when published has a breaking row', () => {
    const report = {
      draft: { flowVersionId: 'dv', computedAt: 'now', drift: [] as FlowComponentDriftDTO['drift'] },
      published: { flowVersionId: 'pv', computedAt: 'now', drift: [
        { vertexId: 'v1', componentId: 'test.x', stampedVersion: 1, liveVersion: 2, hasBreaking: true,
          entries: [{ version: 2, breaking: true, summary: 'x breaking', releasedAt: '2026-05-15' }] },
      ] },
    };
    render(<UpdateComponentsModal report={report} dirty={false} onClose={() => {}} />, { wrapper: wrap() });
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
    render(<UpdateComponentsModal report={report} dirty={false} onClose={() => {}} />, { wrapper: wrap() });
    expect(screen.getByText(/upgrade the components above/i)).toBeInTheDocument();
    expect(screen.queryByTestId('modal-publish-stub')).toBeNull();
  });
});
