import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PublishButton } from './PublishButton';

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

const { mockPush } = vi.hoisted(() => ({ mockPush: vi.fn() }));
vi.mock('@/stores/alertStore', () => ({
  useAlertStore: () => ({ push: mockPush }),
}));

function renderBtn(props: Partial<Parameters<typeof PublishButton>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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

  it('calls onPublishFailed with deduped nodeIds when publish returns 422 with validation errors', async () => {
    const error422 = {
      response: {
        data: {
          errors: [
            { code: 'MISSING_REQUIRED_INPUT', nodeId: 'n1', inputName: 'channel' },
            { code: 'MISSING_REQUIRED_INPUT', nodeId: 'n1', inputName: 'timestamp' },
            { code: 'MISSING_REQUIRED_INPUT', nodeId: 'n2', inputName: 'subject' },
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

    await waitFor(() => expect(onFailed).toHaveBeenCalledWith(['n1', 'n2']));
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        title: expect.stringMatching(/2 nodes have/i),
      }),
    );
  });

  it('uses singular toast wording when exactly one node has validation errors', async () => {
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
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'error',
        title: expect.stringMatching(/1 node has/i),
      }),
    );
  });

  it('falls back to publish.failed toast when 422 has no nodeIds', async () => {
    mockMutateAsync.mockRejectedValueOnce({ response: { data: { errors: [] } } });
    renderBtn({ dirty: false, draftVersionId: 'd1', publishedVersionId: 'p1' });
    fireEvent.click(screen.getByTestId('publish-button'));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' })),
    );
  });
});
