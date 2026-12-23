import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { Palette } from './Palette';
import * as compatibility from './compatibility';

vi.mock('./compatibility', { spy: true });

const apiManifest: ComponentManifestDTO = {
  componentId: 'api', vendor: 'core', name: 'api', displayName: 'API',
  description: '', icon: '', category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION, version: 1,
  inputs: [],
  outputs: [{ name: 'result', displayName: 'Result', type: 'HANDLE', handleType: 'json' }],
} as unknown as ComponentManifestDTO;
const dataMapperManifest: ComponentManifestDTO = {
  componentId: 'data-mapper', vendor: 'core', name: 'data-mapper', displayName: 'Data Mapper',
  description: '', icon: '', category: ComponentCategoryENUM.LOGIC,
  kind: ComponentKindENUM.ACTION, version: 1,
  inputs: [{ name: 'source', displayName: 'Source', type: InputTypeENUM.HANDLE, accepts: 'json' }],
  outputs: [{ name: 'result', displayName: 'Result', type: 'HANDLE', handleType: 'json' }],
} as unknown as ComponentManifestDTO;
const adpApiManifest: ComponentManifestDTO = {
  componentId: 'adp-api-request', vendor: 'adp', name: 'adp-api-request', displayName: 'ADP API Request',
  description: '', icon: '', category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION, version: 1,
  inputs: [],
  outputs: [{ name: 'connection', displayName: 'Connection', type: 'HANDLE', handleType: 'ADPConnection' }],
} as unknown as ComponentManifestDTO;
const adpAuthManifest: ComponentManifestDTO = {
  componentId: 'adp-auth', vendor: 'adp', name: 'adp-auth', displayName: 'ADP Auth',
  description: '', icon: '', category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION, version: 1,
  inputs: [],
  outputs: [{ name: 'connection', displayName: 'Connection', type: 'HANDLE', handleType: 'ADPConnection' }],
} as unknown as ComponentManifestDTO;

const fixture = [apiManifest, dataMapperManifest, adpApiManifest, adpAuthManifest];

vi.mock('@/api/components', () => ({ getComponents: vi.fn(async () => fixture) }));
vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: {
    userPermissions: { organizationId: string | null }[];
    hasPermission: (orgId: string | null, perm: string) => boolean;
  }) => T) =>
    sel({
      userPermissions: [{ organizationId: 'org-1' }],
      hasPermission: () => false,
    }),
}));
// Mock useActiveOrgId so the Palette and manifests hooks always see a stable
// orgId without needing a full router+impersonation query chain.
vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'org-1' }));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

/**
 * Wait for manifests to load (Connectors rail button loses its aria-disabled),
 * then click it to open the drawer.
 */
async function openDrawerViaConnectors() {
  // Wait until React Query has fetched and the Connectors button is interactive.
  await waitFor(() => {
    const btn = screen.getByRole('button', { name: 'Connectors' });
    expect(btn).not.toHaveAttribute('aria-disabled');
  });
  fireEvent.click(screen.getByRole('button', { name: 'Connectors' }));
  return screen.findByPlaceholderText(/search/i);
}

describe('Palette', () => {
  it('rail visible, drawer hidden by default', () => {
    render(<Palette />, { wrapper });
    expect(screen.getByRole('button', { name: 'Connectors' })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/search/i)).not.toBeInTheDocument();
  });

  it('clicking a non-empty rail category opens the drawer', async () => {
    render(<Palette />, { wrapper });
    await openDrawerViaConnectors();
    expect(screen.getByPlaceholderText(/search/i)).toBeInTheDocument();
  });

  it('close button closes the drawer', async () => {
    render(<Palette />, { wrapper });
    await openDrawerViaConnectors();
    fireEvent.click(screen.getByRole('button', { name: /close palette/i }));
    expect(screen.queryByPlaceholderText(/search/i)).not.toBeInTheDocument();
  });

  it('renders non-auth connectors and hides auth after palette filtering logic runs', async () => {
    render(<Palette />, { wrapper });
    const search = await openDrawerViaConnectors();
    expect(screen.getByText('ADP Auth')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'API Request' } });
    expect(screen.getByText('ADP API Request')).toBeInTheDocument();
    expect(screen.queryByText('ADP Auth')).not.toBeInTheDocument();
  });
});

describe('Palette compatibility filter', () => {
  function selectedNode(id: string, componentId: string): Node {
    return { id, type: 'component', position: { x: 0, y: 0 }, data: { componentId } } as unknown as Node;
  }

  it('does not show the banner when no nodes are selected', async () => {
    render(<Palette />, { wrapper });
    await openDrawerViaConnectors();
    expect(screen.queryByText(/compatible with selection/i)).not.toBeInTheDocument();
  });

  it('filters to compatible items when one node is selected', async () => {
    render(<Palette selectedNodes={[selectedNode('n1', 'api')]} />, { wrapper });
    await openDrawerViaConnectors();
    expect(await screen.findByText(/compatible with selection/i)).toBeInTheDocument();
    expect(screen.getByText('Data Mapper')).toBeInTheDocument();
    expect(screen.queryByText('ADP API Request')).not.toBeInTheDocument();
  });

  it('clicking Show all clears the filter', async () => {
    render(<Palette selectedNodes={[selectedNode('n1', 'api')]} />, { wrapper });
    await openDrawerViaConnectors();
    await screen.findByText(/compatible with selection/i);
    fireEvent.click(screen.getByRole('button', { name: /show all/i }));
    expect(screen.queryByText(/compatible with selection/i)).not.toBeInTheDocument();
    expect(screen.getByText('ADP API Request')).toBeInTheDocument();
  });

  it('changing selectedNodes re-engages the filter', async () => {
    const { rerender } = render(
      <Palette selectedNodes={[selectedNode('n1', 'api')]} />,
      { wrapper },
    );
    await openDrawerViaConnectors();
    await screen.findByText(/compatible with selection/i);
    fireEvent.click(screen.getByRole('button', { name: /show all/i }));
    expect(screen.queryByText(/compatible with selection/i)).not.toBeInTheDocument();
    rerender(<Palette selectedNodes={[selectedNode('n2', 'api')]} />);
    expect(screen.getByText(/compatible with selection/i)).toBeInTheDocument();
  });

  it('keeps "Show all" when a node changes while the selection stays (web-045-01)', async () => {
    const { rerender } = render(<Palette selectedNodes={[selectedNode('n1', 'api')]} />, { wrapper });
    await openDrawerViaConnectors();
    await screen.findByText(/compatible with selection/i);
    fireEvent.click(screen.getByRole('button', { name: /show all/i }));
    rerender(<Palette selectedNodes={[{ ...selectedNode('n1', 'api'), position: { x: 9, y: 9 } }]} />);
    expect(screen.queryByText(/compatible with selection/i)).not.toBeInTheDocument();
  });

  it('does not work out what fits while it is closed or a node is dragged', async () => {
    const compute = vi.mocked(compatibility.computeCompatibleComponentIds);
    compute.mockClear();
    const { rerender } = render(<Palette selectedNodes={[selectedNode('n1', 'api')]} />, { wrapper });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Connectors' })).not.toHaveAttribute('aria-disabled'));
    expect(compute).not.toHaveBeenCalled();
    await openDrawerViaConnectors();
    const before = compute.mock.calls.length;
    expect(before).toBeGreaterThan(0);
    rerender(<Palette selectedNodes={[{ ...selectedNode('n1', 'api'), position: { x: 9, y: 9 } }]} />);
    expect(compute).toHaveBeenCalledTimes(before);
  });
});
