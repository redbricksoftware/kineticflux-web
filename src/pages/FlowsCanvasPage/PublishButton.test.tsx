import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PublishButton } from './PublishButton';

vi.mock('@/api/flows/usePublishFlow', () => ({
  usePublishFlow: () => ({
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: () => ({ push: vi.fn() }),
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
});
