import { AxiosError } from 'axios';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/auth/authStore';
import { PublishButton } from './PublishButton';
import { ShownVersionContext } from './shownVersionContext';
import { useErrorConsoleStore } from '@/stores/errorConsoleStore';
import { flowQueryKey } from '@/api/flows/useFlow';
import { componentsQueryKey } from '@/hooks/useComponentManifests';

/** The saved flow, as the canvas has loaded it. */
const FLOW = {
  draftVersion: { data: { nodes: [{ id: '5c5c5c5c-1', data: { componentId: 'slack.post' } }, { id: 'aaaaaaaa-1', data: { label: 'Tell the team' } }], edges: [] } },
};

const { mockMutateAsync, mockIsPending } = vi.hoisted(() => ({
  mockMutateAsync: vi.fn().mockResolvedValue({}),
  mockIsPending: { value: false },
}));
vi.mock('@/api/flows/usePublishFlow', () => ({
  usePublishFlow: () => ({
    mutateAsync: mockMutateAsync,
    isPending: mockIsPending.value,
  }),
}));

// `reportError` reaches the store imperatively via `useAlertStore.getState()`,
// so the mock has to expose BOTH shapes the app uses — the hook call and the
// static getState accessor. Without getState the publish error path throws
// inside the catch block and the test failure points nowhere near the cause.
const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }));
vi.mock('@/stores/alertStore', () => {
  const state = { push: mockPush };
  const useAlertStore = <T,>(selector?: (s: typeof state) => T) =>
    selector ? selector(state) : state;
  useAlertStore.getState = () => state;
  return { useAlertStore };
});

function renderBtn(props: Partial<Parameters<typeof PublishButton>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(flowQueryKey('org-1', 'flow-1'), FLOW);
  qc.setQueryData(componentsQueryKey('org-1'), [{ componentId: 'slack.post', displayName: 'Post Message' }]);
  return render(
    <QueryClientProvider client={qc}>
      <PublishButton
        orgId="org-1"
        flowId="flow-1"
        dirty={false}
        draftVersionId={null}
        publishedVersionId={null}
        canPublish
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe('PublishButton', () => {
  beforeEach(() => {
    mockMutateAsync.mockReset();
    mockMutateAsync.mockResolvedValue({});
    mockPush.mockReset();
    useErrorConsoleStore.getState().clear();
  });

  it('returns null when canPublish is false', () => {
    const { container } = renderBtn({ canPublish: false });
    expect(container.firstChild).toBeNull();
  });

  it('renders Save-first state (disabled) when dirty', () => {
    renderBtn({ dirty: true, draftVersionId: 'a', publishedVersionId: 'b' });
    const btn = screen.getByTestId('publish-button');
    expect(btn).toHaveTextContent(/save first/i);
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('data-state', 'unsaved');
    expect(btn).toHaveAttribute('title', expect.stringMatching(/save your changes/i));
  });

  it('renders Publish-draft state (enabled) when not dirty and draft != published', () => {
    renderBtn({ dirty: false, draftVersionId: 'draft-1', publishedVersionId: 'pub-1' });
    const btn = screen.getByTestId('publish-button');
    expect(btn).toHaveTextContent(/publish draft/i);
    expect(btn).toBeEnabled();
    expect(btn).toHaveAttribute('data-state', 'unpublished');
  });

  it('renders first-publish button and dialog copy when never published yet', async () => {
    renderBtn({ dirty: false, draftVersionId: 'draft-1', publishedVersionId: null });
    const btn = screen.getByTestId('publish-button');
    expect(btn).toHaveTextContent(/^Publish$/);
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Publish this flow?');
    expect(dialog).toHaveTextContent('This makes the flow live so its triggers and schedules can start runs.');
    expect(dialog).not.toHaveTextContent(/changes since|current draft/i);
  });

  it('renders Published state (disabled) when in sync', () => {
    renderBtn({ dirty: false, draftVersionId: 'same', publishedVersionId: 'same' });
    const btn = screen.getByTestId('publish-button');
    expect(btn).toHaveTextContent(/^published$/i);
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('data-state', 'published');
  });

    it('does not render the publish-state-indicator pill', () => {
    renderBtn({ dirty: true });
    expect(screen.queryByTestId('publish-state-indicator')).not.toBeInTheDocument();
  });

  it('warns about missing required inputs inside the confirm dialog and jumps to the step', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData(flowQueryKey('org-1', 'flow-1'), {
      draftVersion: {
        data: {
          nodes: [{ id: 'http-1', data: { componentId: 'core.http', url: '' } }],
          edges: [],
        },
      },
    });
    qc.setQueryData(componentsQueryKey('org-1'), [
      {
        componentId: 'core.http',
        name: 'http',
        displayName: 'HTTP Request',
        inputs: [{ type: 'STRING', name: 'url', displayName: 'URL', required: true }],
      },
    ]);
    const onSelectNode = vi.fn();
    render(
      <QueryClientProvider client={qc}>
        <PublishButton
          orgId="org-1"
          flowId="flow-1"
          dirty={false}
          draftVersionId="draft-1"
          publishedVersionId="pub-1"
          canPublish
          onSelectNode={onSelectNode}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByTestId('publish-button'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('1 step is missing required inputs:');
    expect(dialog).toHaveTextContent('HTTP Request: URL');
    expect(within(dialog).getByRole('button', { name: 'Publish' })).toBeEnabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Open step' }));
    expect(onSelectNode).toHaveBeenCalledWith('http-1');
  });

  it('warns about malformed URLs and invalid JavaScript without blocking publish', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    qc.setQueryData(flowQueryKey('org-1', 'flow-1'), {
      draftVersion: {
        data: {
          nodes: [
            { id: 'http-1', data: { componentId: 'core.http-request', url: 'not-a-valid-url' } },
            {
              id: 'dm-1',
              data: {
                componentId: 'core.data-mapper',
                config: {
                  mappings: [
                    {
                      id: 'm-1',
                      scope: '$',
                      sourcePath: '$.a',
                      targetPath: '$.greeting',
                      transforms: [{ kind: 'js', source: 'return {{{' }],
                    },
                  ],
                  dynamicFields: [],
                },
              },
            },
          ],
          edges: [],
        },
      },
    });
    qc.setQueryData(componentsQueryKey('org-1'), [
      {
        componentId: 'core.http-request',
        name: 'http-request',
        displayName: 'HTTP Request',
        inputs: [{ type: 'STRING', name: 'url', displayName: 'URL', required: true }],
      },
      {
        componentId: 'core.data-mapper',
        name: 'data-mapper',
        displayName: 'Data Mapper',
        inputs: [{ type: 'DATA_MAPPER_CONFIG', name: 'config', displayName: 'Config', required: true }],
      },
    ]);
    const onSelectNode = vi.fn();
    render(
      <QueryClientProvider client={qc}>
        <PublishButton
          orgId="org-1"
          flowId="flow-1"
          dirty={false}
          draftVersionId="draft-1"
          publishedVersionId="pub-1"
          canPublish
          onSelectNode={onSelectNode}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByTestId('publish-button'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('2 steps have possible configuration issues:');
    expect(dialog).toHaveTextContent('HTTP Request: invalid URL (URL)');
    expect(dialog).toHaveTextContent('Data Mapper: JavaScript syntax error ($.greeting)');
    const openButtons = within(dialog).getAllByRole('button', { name: 'Open step' });
    expect(openButtons).toHaveLength(2);
    const submitBtn = within(dialog).getByRole('button', { name: 'Publish' });
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);
    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledTimes(1));
  });

  it('says which steps can never run, and keeps that on the screen', async () => {
    mockMutateAsync.mockResolvedValue({
      warnings: [
        { code: 'STEP_NEVER_RUNS', nodeId: 'aaaaaaaa-1', inputNames: [] },
        { code: 'STEP_NEVER_RUNS', nodeId: 'bbbbbbbb-2', inputNames: ['subject', 'body'] },
        { code: 'SOMETHING_NEWER', nodeId: 'cccccccc-3' },
      ],
    });
    const onPublished = vi.fn();
    renderBtn({ draftVersionId: 'draft-1', publishedVersionId: 'pub-1', onPublished });
    fireEvent.click(screen.getByTestId('publish-button'));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^publish$/i }));
    await waitFor(() => expect(onPublished).toHaveBeenCalledWith(['aaaaaaaa-1', 'bbbbbbbb-2']));
    expect(mockPush.mock.calls).toEqual([
      [
        {
          variant: 'warning',
          title: 'Flow published, but 2 steps can never run',
          description: "Node Tell the team: nothing ever starts it. Node bbbbbbbb: no run ever supplies 'subject', 'body'.",
          ttl: null,
        },
      ],
    ]);
  });

  it('says which triggers stay switched off, beside the steps that never run', async () => {
    mockMutateAsync.mockResolvedValue({
      warnings: [
        { code: 'STEP_NEVER_RUNS', nodeId: 'aaaaaaaa-1', inputNames: [] },
        { code: 'TRIGGER_SWITCHED_OFF', nodeId: 'bbbbbbbb-2' },
      ],
    });
    const onPublished = vi.fn();
    renderBtn({ draftVersionId: 'draft-1', publishedVersionId: 'pub-1', onPublished });
    fireEvent.click(screen.getByTestId('publish-button'));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^publish$/i }));
    await waitFor(() => expect(onPublished).toHaveBeenCalledWith(['aaaaaaaa-1']));
    expect(mockPush.mock.calls.map(([a]) => a as object)).toEqual([
      expect.objectContaining({ variant: 'warning', title: 'Flow published, but 1 step can never run' }),
      {
        variant: 'warning',
        title: 'Flow published, but 1 trigger is switched off',
        description: 'Node bbbbbbbb: it starts no runs until it is switched on again.',
        ttl: null,
      },
    ]);
  });

  it('calls onPublishFailed with deduped nodeIds when publish returns 422 with validation errors', async () => {
    const error422 = {
      response: {
        data: {
          errors: [
            { code: 'MISSING_REQUIRED_INPUT', nodeId: 'n1', inputName: 'channel' },
            { code: 'MISSING_REQUIRED_INPUT', nodeId: 'n1', inputName: 'timestamp' },
            { code: 'MISSING_REQUIRED_INPUT', nodeId: '5c5c5c5c-1', inputName: 'subject' },
          ],
        },
      },
    };
    mockMutateAsync.mockRejectedValueOnce(error422);
    const onFailed = vi.fn();

    renderBtn({
      dirty: false,
      draftVersionId: 'draft-1',
      publishedVersionId: 'pub-1',
      onPublishFailed: onFailed,
    });

    // Open confirm dialog
    fireEvent.click(screen.getByTestId('publish-button'));

    // The dialog's submit button is "Publish" — disambiguate via dialog scope.
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(onFailed).toHaveBeenCalledWith(['n1', '5c5c5c5c-1']));
    // BUG-QA-3: one toast PER error carrying the server's actual detail —
    // not a single "2 nodes have validation errors" count with the code,
    // inputName and referencedNodeId thrown away.
    expect(mockPush).toHaveBeenCalledTimes(3);
    const titles = mockPush.mock.calls.map((c) => (c[0] as { title: string }).title);
    expect(titles).toEqual([
      "node n1: 'channel' is required",
      "node n1: 'timestamp' is required",
      // By name, as on the canvas (web-910-09).
      "node Post Message: 'subject' is required",
    ]);
  });

  it('says which step is on a tier that cannot be used, and marks it', async () => {
    mockMutateAsync.mockRejectedValueOnce({ response: { data: { errors: [{ code: 'TIER_NOT_AVAILABLE', nodeId: '5c5c5c5c-1', tierKey: 'FOCUS', tierVersion: '2.0', message: 'raw' }] } } });
    const onPublishFailed = vi.fn();
    renderBtn({ dirty: false, draftVersionId: 'draft-1', publishedVersionId: 'pub-1', onPublishFailed });
    fireEvent.click(screen.getByTestId('publish-button'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(onPublishFailed).toHaveBeenCalledWith(['5c5c5c5c-1']));
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/node Post Message: the tier Focus 2\.0 cannot be used here/) as string }));
  });

  it('records the raw 422 payload in the error console under the publish boundary', async () => {
    mockMutateAsync.mockRejectedValueOnce({
      response: {
        data: {
          errors: [
            {
              code: 'TEMPLATE_UNKNOWN_NODE_REF',
              nodeId: 'render-1',
              inputName: 'template',
              referencedNodeId: 'name',
            },
          ],
        },
      },
    });

    renderBtn({ dirty: false, draftVersionId: 'draft-1', publishedVersionId: 'pub-1' });
    fireEvent.click(screen.getByTestId('publish-button'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }));

    // The detail the QA sweep could only recover from the network tab.
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'error',
          title: "node render-1: 'template' references unknown node name",
        }),
      ),
    );

    const entries = useErrorConsoleStore.getState().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]?.boundary).toBe('publish');
    expect(entries[0]?.id).toBe('canvas.publish');
    // 'publish' must not borrow save's summary copy.
    expect(entries[0]?.summary).toMatch(/publish failed/i);
    expect(entries[0]?.summary).not.toMatch(/save failed/i);
  });

  it('uses per-error detail (not a count) when exactly one node has validation errors', async () => {
    const error422 = {
      response: {
        data: {
          errors: [
            { code: 'MISSING_REQUIRED_INPUT', nodeId: 'only-node', inputName: 'channel' },
          ],
        },
      },
    };
    mockMutateAsync.mockRejectedValueOnce(error422);
    const onFailed = vi.fn();

    renderBtn({
      dirty: false,
      draftVersionId: 'draft-1',
      publishedVersionId: 'pub-1',
      onPublishFailed: onFailed,
    });

    fireEvent.click(screen.getByTestId('publish-button'));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(onFailed).toHaveBeenCalledWith(['only-node']));
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        // formatValidationError shortens ids past 8 chars ('only-node' -> 'only-nod').
        title: "node only-nod: 'channel' is required",
      }),
    );
  });

  it('falls back to the generic publish.failed toast (with a details affordance) when the body carries no errors', async () => {
    mockMutateAsync.mockRejectedValueOnce({ response: { data: { errors: [] } } });
    renderBtn({ dirty: false, draftVersionId: 'd1', publishedVersionId: 'p1' });
    fireEvent.click(screen.getByTestId('publish-button'));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'error',
          title: expect.stringMatching(/publish failed/i),
          action: expect.objectContaining({ label: expect.any(String) }),
        }),
      ),
    );
    expect(useErrorConsoleStore.getState().entries[0]?.boundary).toBe('publish');
  });

  // svc-056-03: it was "Publish failed. Please try again.", which cannot help.
  it.each([
    [{ code: 'FLOW_LOCKED', lockedByName: 'Ada' }, 'Nothing was published: the flow is locked', /^Ada has locked this flow/],
    [{ code: 'FLOW_LOCKED', lockedByName: null }, 'Nothing was published: the flow is locked', /^Another user has locked/],
    [{ message: 'The flow has no trigger.' }, 'Publish failed. Please try again. The flow has no trigger.', undefined],
  ])('says why svc refused: %j', async (data, title, description) => {
    mockMutateAsync.mockRejectedValueOnce(new AxiosError('409', undefined, undefined, undefined, { status: 409, data } as never));
    renderBtn({ dirty: false, draftVersionId: 'd1', publishedVersionId: 'p1' });
    fireEvent.click(screen.getByTestId('publish-button'));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    const alert = mockPush.mock.calls[0]![0] as { title: string; description?: string };
    expect(alert).toMatchObject({ variant: 'error', title });
    if (description) expect(alert.description).toMatch(description);
  });

  describe('when somebody saves in the meantime (web-918-01)', () => {
    const confirm = () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }));
    const open = () => fireEvent.click(screen.getByTestId('publish-button'));
    const tree = (draftVersionId: string, shown?: () => string | null) => (
      <QueryClientProvider client={qc}>
        <ShownVersionContext.Provider value={shown ?? null}>
          <PublishButton orgId="org-1" flowId="flow-1" dirty={false} draftVersionId={draftVersionId} publishedVersionId="pub-1" canPublish />
        </ShownVersionContext.Provider>
      </QueryClientProvider>
    );
    let qc: QueryClient;
    beforeEach(() => {
      qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
      qc.setQueryData(flowQueryKey('org-1', 'flow-1'), FLOW);
      qc.setQueryData(componentsQueryKey('org-1'), []);
    });

    it('publishes the version that was shown when the dialog was opened', async () => {
      const { rerender } = render(tree('mine'));
      open();
      rerender(tree('theirs'));
      confirm();
      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledWith('mine'));
    });

    it('takes the version of the canvas, which is ahead of the flow just after a save', async () => {
      render(tree('before-the-save', () => 'just-saved'));
      open();
      confirm();
      await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledWith('just-saved'));
    });

    it.each([
      [{ updatedByUserId: 'u-2', updatedByName: 'Ada' }, 'Ada saved a newer version.'],
      [{ updatedByUserId: 'u-2', updatedByName: 'Ada', updatedAt: {} }, 'Ada saved a newer version.'],
      [{ updatedByUserId: 'u-2', updatedByName: null, updatedAt: '2026-12-22T10:00:00.000Z' }, /^Another user saved a newer version at .*2026/],
      [{ updatedByUserId: 'u-me', updatedByName: 'Me' }, 'A newer version was saved with your account'],
    ])('says that nothing was published, and loads the newer version', async (body, who) => {
      useAuthStore.setState({ user: { userId: 'u-me' } as never });
      const invalidate = vi.spyOn(qc, 'invalidateQueries');
      mockMutateAsync.mockRejectedValueOnce({ response: { status: 409, data: { code: 'FLOW_VERSION_STALE', currentVersionId: 'v9', ...body } } });
      render(tree('mine'));
      open();
      confirm();
      await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
      const alert = mockPush.mock.calls[0]![0] as { variant: string; title: string; description: string };
      expect(alert).toMatchObject({ variant: 'warning', title: 'Nothing was published: the flow has changed in the meantime', ttl: null });
      expect(alert.description).toMatch(who);
      expect(alert.description).toMatch(/Look at it, and then publish again/);
      expect(invalidate).toHaveBeenCalledWith({ queryKey: flowQueryKey('org-1', 'flow-1') });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });
  });
});
