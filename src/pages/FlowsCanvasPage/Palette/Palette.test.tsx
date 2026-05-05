import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Palette } from './Palette';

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
const adpAuthManifest: ComponentManifestDTO = {
  componentId: 'adp-auth', vendor: 'adp', name: 'adp-auth', displayName: 'ADP Auth',
  description: '', icon: '', category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION, version: 1,
  inputs: [],
  outputs: [{ name: 'connection', displayName: 'Connection', type: 'HANDLE', handleType: 'ADPConnection' }],
} as unknown as ComponentManifestDTO;

const fixture = [apiManifest, dataMapperManifest, adpAuthManifest];

vi.mock('@/api/components', () => ({ getComponents: vi.fn(async () => fixture) }));
vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: { userPermissions: { organizationId: string | null }[] }) => T) =>
    sel({ userPermissions: [{ organizationId: 'org-1' }] }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('Palette', () => {
  it('rail visible, drawer hidden by default', () => {
    render(<Palette />, { wrapper });
    expect(screen.getByRole('button', { name: /add component/i })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/search/i)).not.toBeInTheDocument();
  });

  it('toggles drawer open and closed on rail + click', async () => {
    render(<Palette />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: /add component/i }));
    expect(await screen.findByPlaceholderText(/search/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /add component/i }));
    expect(screen.queryByPlaceholderText(/search/i)).not.toBeInTheDocument();
  });
});

describe('Palette compatibility filter', () => {
  function selectedNode(id: string, componentId: string): Node {
    return { id, type: 'component', position: { x: 0, y: 0 }, data: { componentId } } as unknown as Node;
  }

  it('does not show the pill when no nodes are selected', async () => {
    render(<Palette selectedNodes={[]} />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: /add component/i }));
    await screen.findByPlaceholderText(/search/i);
    expect(screen.queryByText(/compatible with selection/i)).not.toBeInTheDocument();
  });

  it('filters to compatible items when one node is selected', async () => {
    render(<Palette selectedNodes={[selectedNode('n1', 'api')]} />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: /add component/i }));
    await screen.findByPlaceholderText(/search/i);
    expect(await screen.findByText(/compatible with selection/i)).toBeInTheDocument();
    expect(screen.getByText('Data Mapper')).toBeInTheDocument();
    expect(screen.queryByText('ADP Auth')).not.toBeInTheDocument();
  });

  it('clicking Show all clears the filter', async () => {
    render(<Palette selectedNodes={[selectedNode('n1', 'api')]} />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: /add component/i }));
    await screen.findByPlaceholderText(/search/i);
    await screen.findByText(/compatible with selection/i);
    fireEvent.click(screen.getByRole('button', { name: /show all/i }));
    expect(screen.queryByText(/compatible with selection/i)).not.toBeInTheDocument();
    expect(screen.getByText('ADP Auth')).toBeInTheDocument();
  });

  it('changing selectedNodes re-engages the filter', async () => {
    const { rerender } = render(
      <Palette selectedNodes={[selectedNode('n1', 'api')]} />,
      { wrapper },
    );
    fireEvent.click(screen.getByRole('button', { name: /add component/i }));
    await screen.findByPlaceholderText(/search/i);
    await screen.findByText(/compatible with selection/i);
    fireEvent.click(screen.getByRole('button', { name: /show all/i }));
    expect(screen.queryByText(/compatible with selection/i)).not.toBeInTheDocument();
    rerender(<Palette selectedNodes={[selectedNode('n2', 'api')]} />);
    expect(screen.getByText(/compatible with selection/i)).toBeInTheDocument();
  });
});
