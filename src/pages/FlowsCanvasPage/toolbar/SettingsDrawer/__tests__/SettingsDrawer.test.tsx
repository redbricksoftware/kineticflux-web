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
    const state = { push: vi.fn(), dismiss: vi.fn(), alerts: [] };
    return selector ? selector(state) : state;
  },
}));

const { versions } = vi.hoisted(() => ({ versions: [] as object[] }));
vi.mock('@/api/flows/useFlowVersions', () => ({
  useFlowVersions: () => ({
    data: { pages: [{ items: versions }] },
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

  // web-048-03, web-907-05
  it.each([true, false])('the history says that a revert loses unsaved changes only if there are some (%s)', async (dirty) => {
    versions.splice(0, versions.length, { flowVersionId: 'v1', flowId: 'flow-1', versionNumber: 1, createdAt: new Date().toISOString(), createdByUserId: 'u' });
    renderOpen({ dirty });
    await userEvent.click(screen.getByRole('tab', { name: /history/i }));
    await userEvent.click(await screen.findByTestId('version-revert-v1'));
    expect(await screen.findByText(/your draft is replaced/i)).toBeInTheDocument();
    expect(screen.queryAllByText(/changes that you have not saved are lost/i)).toHaveLength(dirty ? 1 : 0);
    versions.length = 0;
  });

  it('calls onClose on Escape', async () => {
    const onClose = vi.fn();
    renderOpen({ onClose });
    const user = userEvent.setup();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders a close button that calls onClose', async () => {
    const onClose = vi.fn();
    renderOpen({ onClose });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /close/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows the signed-in author name in History when createdByUserId matches', async () => {
    const { useAuthStore } = await import('@/auth/authStore');
    useAuthStore.setState({
      user: { userId: 'u-self', name: 'Alice Reviewer', emailOrUserName: 'alice@example.com' } as never,
    });
    versions.splice(0, versions.length, {
      flowVersionId: 'v-self',
      flowId: 'flow-1',
      versionNumber: 2,
      createdAt: new Date().toISOString(),
      createdByUserId: 'u-self',
    });
    renderOpen();
    await userEvent.click(screen.getByRole('tab', { name: /history/i }));
    expect(await screen.findByText(/by Alice Reviewer/)).toBeInTheDocument();
    versions.length = 0;
    useAuthStore.setState({ user: null });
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
