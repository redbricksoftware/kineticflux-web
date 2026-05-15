import { render, screen } from '@testing-library/react';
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

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { hasPermission: () => boolean }) => unknown) =>
    selector({ hasPermission: () => true }),
}));
vi.mock('@/api/templates/useCreateTemplate', () => ({
  useCreateTemplate: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/api/templates/useUpdateTemplate', () => ({
  useUpdateTemplate: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/api/templates/useListTemplates', () => ({
  useListTemplates: () => ({ data: [] }),
}));
vi.mock('@/api/categories/useListCategories', () => ({
  useListCategories: () => ({ data: [] }),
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
          canSaveTemplate
          hasCostBearing
          flow={{ name: 'My flow', description: null, icon: null, gradient: null }}
          flowFailureContact={null}
          draftVersionId={null}
          publishedVersionId={null}
          flowDataForEstimate={{ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }}
          flowGraphForTemplate={{ nodes: [], edges: [] }}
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

  it('closes on Escape and returns focus to the gear', async () => {
    const user = userEvent.setup();
    renderTrigger();
    const gear = screen.getByRole('button', { name: /flow settings/i });
    await user.click(gear);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: /flow settings/i })).not.toBeInTheDocument();
    expect(gear).toHaveFocus();
  });
});
