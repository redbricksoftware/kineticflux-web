import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsDrawer } from '../SettingsDrawer';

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

function renderOpen(overrides: Partial<Parameters<typeof SettingsDrawer>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <SettingsDrawer
        open
        onClose={vi.fn()}
        flowId="flow-1"
        organizationId="org-1"
        canEdit
        canPublish
        canSaveTemplate
        hasCostBearing
        flow={{ name: 'X', description: null, icon: null, gradient: null }}
        flowFailureContact={null}
        draftVersionId={null}
        publishedVersionId={null}
        flowDataForEstimate={{ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }}
        flowGraphForTemplate={{ nodes: [], edges: [] }}
        {...overrides}
      />
    </QueryClientProvider>,
  );
}

describe('SettingsDrawer', () => {
  it('renders Info, Settings, History, Cost, Template tabs by default', () => {
    renderOpen();
    expect(screen.getByRole('tab', { name: /info/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /history/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /cost/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /template/i })).toBeInTheDocument();
  });

  it('hides Template tab when canSaveTemplate is false', () => {
    renderOpen({ canSaveTemplate: false });
    expect(screen.queryByRole('tab', { name: /template/i })).not.toBeInTheDocument();
  });

  it('marks Cost tab aria-disabled when no cost-bearing components', () => {
    renderOpen({ hasCostBearing: false });
    expect(screen.getByRole('tab', { name: /cost/i })).toHaveAttribute('aria-disabled', 'true');
  });

  it('switches active tab on click', async () => {
    const user = userEvent.setup();
    renderOpen();
    await user.click(screen.getByRole('tab', { name: /settings/i }));
    expect(screen.getByRole('tab', { name: /settings/i, selected: true })).toBeInTheDocument();
  });

  it('calls onClose when backdrop click closes the dialog', async () => {
    const onClose = vi.fn();
    renderOpen({ onClose });
    // Radix Dialog closes on Escape; simulate it
    const user = userEvent.setup();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
