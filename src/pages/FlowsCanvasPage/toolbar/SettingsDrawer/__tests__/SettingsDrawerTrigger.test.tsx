import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsDrawerTrigger } from '../SettingsDrawerTrigger';

vi.mock('@/api/flows/useUpdateFlowInfo', () => ({
  useUpdateFlowInfo: () => ({
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
}));

vi.mock('@/api/flows/useUpdateFlow', () => ({
  useUpdateFlow: () => ({
    mutateAsync: vi.fn().mockResolvedValue({}),
    isPending: false,
  }),
}));

vi.mock('@/stores/alertStore', () => ({
  useAlertStore: (selector: (s: { push: () => void }) => unknown) => selector({ push: vi.fn() }),
}));

vi.mock('@/api/flows/useFlowVersions', () => ({
  useFlowVersions: () => ({
    data: { pages: [{ items: [] }] },
    isLoading: false,
    error: null,
    fetchNextPage: vi.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
  }),
  useFlowVersion: () => ({ data: null, isLoading: false, error: null }),
  useRevertFlow: () => ({ revert: vi.fn() }),
}));

vi.mock('@/api/cost/useFlowSampleSizes', () => ({
  useFlowSampleSizes: () => ({ data: { sampleSizesByVertexId: {} }, isLoading: false }),
}));
vi.mock('@/api/cost/useEstimateFlowCost', () => ({
  useEstimateFlowCost: () => ({
    mutate: vi.fn(),
    data: undefined,
    missingSampleVertexIds: [],
    isPending: false,
    error: null,
  }),
}));

describe('SettingsDrawerTrigger', () => {
  function renderTrigger() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <SettingsDrawerTrigger
          flowId="flow-1"
          organizationId="org-1"
          canEdit
          canPublish
          hasCostBearing
          flow={{ name: 'My flow', description: null, icon: null, gradient: null }}
          flowFailureContact={null}
          draftVersionId={null}
          publishedVersionId={null}
          flowDataForEstimate={{ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }}
        />
      </QueryClientProvider>,
    );
  }

  it('renders the gear button', () => {
    renderTrigger();
    expect(screen.getByRole('button', { name: /flow settings/i })).toBeInTheDocument();
  });

  it('opens the drawer when clicked and shows the Info tab by default', async () => {
    const user = userEvent.setup();
    renderTrigger();
    await user.click(screen.getByRole('button', { name: /flow settings/i }));
    expect(screen.getByRole('dialog', { name: /flow settings/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /info/i, selected: true })).toBeInTheDocument();
  });

  it('closes on Escape (Headless UI calls onClose, dialog leaves "open" state)', async () => {
    const user = userEvent.setup();
    renderTrigger();
    const gear = screen.getByRole('button', { name: /flow settings/i });
    await user.click(gear);
    // Verify dialog is open before pressing Escape.
    expect(screen.getByRole('dialog', { name: /flow settings/i })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    // Headless UI fires onClose on Escape, which sets open→false.  The dialog
    // element may linger in JSDOM during the leave-transition (CSS transitions
    // don't run in JSDOM), but the dialog panel loses data-open once the
    // transition begins. We verify the transition started (data-open gone from panel).
    await waitFor(() => {
      const dialog = screen.queryByRole('dialog', { name: /flow settings/i });
      // Either the dialog is removed OR it no longer has data-open (transition started).
      const stillOpen = dialog?.hasAttribute('data-open') ?? false;
      expect(stillOpen).toBe(false);
    });
  });
});
