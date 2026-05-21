import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentProps } from 'react';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';
import { RunSnapshotToolbar } from '../RunSnapshotToolbar';

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (selector: (s: { hasPermission: (orgId: string | null, p: PermissionENUM) => boolean }) => unknown) =>
    selector({
      hasPermission: (_orgId: string | null, p: PermissionENUM) => p === PermissionENUM.PRO_SERVICE_QUOTE_SUBMIT,
    }),
}));

vi.mock('@/components/proServiceQuote/ProServiceQuoteSubmitModal', () => ({
  ProServiceQuoteSubmitModal: ({ open }: { open: boolean }) =>
    open ? <div data-testid="proservice-modal" /> : null,
}));

vi.mock('@/pages/FlowsCanvasPage/toolbar/SettingsDrawer/SettingsDrawer', () => ({
  SettingsDrawer: ({ open, mode }: { open: boolean; mode?: string }) =>
    open ? <div data-testid="settings-drawer" data-mode={mode ?? 'edit'} /> : null,
}));

const emptyFlowGraph: FlowGraph = { nodes: [], edges: [], viewport: { x: 0, y: 0, zoom: 1 } };

function r(props: Partial<ComponentProps<typeof RunSnapshotToolbar>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RunSnapshotToolbar
        orgId="o"
        flowId="f"
        flowDeleted={false}
        flowName="My Flow"
        flowDataForEstimate={emptyFlowGraph}
        publishedVersionId={null}
        draftVersionId={null}
        hasCostBearing={true}
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe('RunSnapshotToolbar', () => {
  it('opens Pro Services modal when the button is clicked', () => {
    r();
    fireEvent.click(screen.getByRole('button', { name: /request pro services/i }));
    expect(screen.getByTestId('proservice-modal')).toBeInTheDocument();
  });

  it('opens SettingsDrawer with mode=snapshot when the settings button is clicked', () => {
    r();
    fireEvent.click(screen.getByRole('button', { name: /settings/i }));
    const drawer = screen.getByTestId('settings-drawer');
    expect(drawer.getAttribute('data-mode')).toBe('snapshot');
  });

  it('hides Pro Services button when flow is deleted', () => {
    r({ flowDeleted: true });
    expect(screen.queryByRole('button', { name: /request pro services/i })).toBeNull();
  });
});
