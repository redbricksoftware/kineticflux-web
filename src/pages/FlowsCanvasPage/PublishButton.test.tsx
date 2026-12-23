import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PublishButton } from './PublishButton';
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
  const useAlertStore = () => ({ push: mockPush });
  useAlertStore.getState = () => ({ push: mockPush });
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
});
