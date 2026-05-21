import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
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
  useAlertStore: (selector?: (s: { push: () => void; dismiss: () => void; alerts: never[] }) => unknown) => {
    const state = { push: vi.fn(), dismiss: vi.fn(), alerts: [] as never[] };
    return selector ? selector(state) : state;
  },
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

function renderOpen(overrides: Partial<Parameters<typeof SettingsDrawer>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <SettingsDrawer
          open
          onClose={vi.fn()}
          flowId="flow-1"
          organizationId="org-1"
          canEdit
          canPublish
          hasCostBearing
          flow={{ name: 'X', description: null, icon: null, gradient: null }}
          flowFailureContact={null}
          draftVersionId={null}
          publishedVersionId={null}
          flowDataForEstimate={{ nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } }}
          {...overrides}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('SettingsDrawer', () => {
  it('renders Info, Settings, History, Cost tabs', () => {
    renderOpen();
    expect(screen.getByRole('tab', { name: /info/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /history/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /cost/i })).toBeInTheDocument();
  });

  it('does not render a Template tab (templates live on the top bar)', () => {
    renderOpen();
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

  it('calls onClose on Escape', async () => {
    const onClose = vi.fn();
    renderOpen({ onClose });
    const user = userEvent.setup();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("SettingsDrawer mode='snapshot'", () => {
  it('renders only History and Cost tabs', () => {
    renderOpen({ mode: 'snapshot' });
    expect(screen.queryByRole('tab', { name: /info/i })).toBeNull();
    expect(screen.queryByRole('tab', { name: /settings/i })).toBeNull();
    expect(screen.getByRole('tab', { name: /history/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /cost/i })).toBeInTheDocument();
  });

  it('default-selects History tab in snapshot mode', () => {
    renderOpen({ mode: 'snapshot' });
    expect(screen.getByRole('tab', { name: /history/i, selected: true })).toBeInTheDocument();
  });
});
