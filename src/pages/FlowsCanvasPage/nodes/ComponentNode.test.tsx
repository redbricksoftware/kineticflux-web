import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM,
} from '@integrationbuilder/shared-dto';
import type { ComponentManifestDTO } from '@integrationbuilder/shared-dto';
import { ComponentNode } from './ComponentNode';

const fakeManifest: ComponentManifestDTO = {
  componentId: 'adp.adp_auth', vendor: 'adp', name: 'adp_auth',
  displayName: 'ADP Auth', description: 'OAuth + mTLS', icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
  inputs: [
    { type: InputTypeENUM.HANDLE, name: 'tools', displayName: 'Tools', accepts: 'Tool[]' },
    { type: InputTypeENUM.STRING, name: 'token_url', displayName: 'Token URL' },
  ],
  outputs: [{ type: 'HANDLE', name: 'connection', displayName: 'Conn', handleType: 'ADPConnection' }],
};

vi.mock('../Palette/useComponentManifests', () => ({
  useManifest: (id: string) => (id === 'adp.adp_auth' ? fakeManifest : undefined),
  useComponentManifests: () => ({ data: [fakeManifest] }),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: { userPermissions: { organizationId: string | null }[] }) => unknown) =>
    sel({ userPermissions: [{ organizationId: 'org-1' }] }),
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient();
  return <QueryClientProvider client={qc}><ReactFlowProvider>{children}</ReactFlowProvider></QueryClientProvider>;
}

const baseProps = {
  id: 'n1', selected: false, dragging: false, isConnectable: true, zIndex: 0,
  type: 'component', positionAbsoluteX: 0, positionAbsoluteY: 0,
  width: undefined, height: undefined, draggable: true, deletable: true, selectable: true,
} as const;

describe('ComponentNode', () => {
  it('renders header, description, summary, footer buttons', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_auth' }} />, { wrapper });
    expect(screen.getByText('ADP Auth')).toBeInTheDocument();
    expect(screen.getByText(/connector · v1/)).toBeInTheDocument();
    expect(screen.getByText('OAuth + mTLS')).toBeInTheDocument();
    expect(screen.getByText(/2 inputs/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /run component/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /view component details/i })).toBeInTheDocument();
  });

  it('renders one HANDLE input handle and one output handle', () => {
    const { container } = render(
      <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_auth' }} />, { wrapper },
    );
    const handles = container.querySelectorAll('.react-flow__handle');
    // 1 target (HANDLE input "tools") + 1 source (output "connection")
    expect(handles).toHaveLength(2);
  });

  it('renders fallback for unknown componentId', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'nope.gone' }} />, { wrapper });
    expect(screen.getByText(/unknown component/i)).toBeInTheDocument();
    expect(screen.getByText('nope.gone')).toBeInTheDocument();
  });
});
