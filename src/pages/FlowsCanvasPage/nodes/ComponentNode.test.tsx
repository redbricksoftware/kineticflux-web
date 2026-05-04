import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { ComponentNode } from './ComponentNode';
import { RunEventsContext } from '../runs/RunEventsContext';
import type { RunEventsState } from '../runs/useRunEvents';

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

const fakeManifestWithAdvanced: ComponentManifestDTO = {
  ...fakeManifest,
  componentId: 'adp.adp_auth_adv',
  inputs: [
    ...fakeManifest.inputs,
    { type: InputTypeENUM.STRING, name: 'advanced_url', displayName: 'Advanced URL', advanced: true },
  ],
};

vi.mock('../Palette/useComponentManifests', () => ({
  useManifest: (id: string) => {
    if (id === 'adp.adp_auth') return fakeManifest;
    if (id === 'adp.adp_auth_adv') return fakeManifestWithAdvanced;
    return undefined;
  },
  useComponentManifests: () => ({ data: [fakeManifest, fakeManifestWithAdvanced] }),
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
  it('renders header and summary', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_auth' }} />, { wrapper });
    expect(screen.getByText('ADP Auth')).toBeInTheDocument();
    expect(screen.getByText(/connector · v1/)).toBeInTheDocument();
    expect(screen.getByText(/2 inputs/)).toBeInTheDocument();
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

  it('renders inline form rows for non-advanced non-HANDLE inputs', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_auth' }} />, { wrapper });
    // Token URL is a non-advanced STRING input — should appear as a label in NodeInputForm
    expect(screen.getByText('Token URL')).toBeInTheDocument();
  });

  it('Advanced button is hidden when there are 0 advanced inputs', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_auth' }} />, { wrapper });
    expect(screen.queryByRole('button', { name: /advanced/i })).toBeNull();
  });

  it('Advanced button is present and clickable when manifest has advanced inputs', () => {
    render(<ComponentNode {...baseProps} data={{ componentId: 'adp.adp_auth_adv' }} />, { wrapper });
    const btn = screen.getByRole('button', { name: /advanced/i });
    expect(btn).toBeInTheDocument();
    // Clicking the button calls emitAdvancedClick — no assertion needed here since
    // the bus is module-level and tested independently; just verify it doesn't throw.
    fireEvent.click(btn);
  });

  it('reflects vertex status from RunEventsContext via data-status', () => {
    const state: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['n1', 'building']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
    };
    const { container } = render(
      <RunEventsContext.Provider value={state}>
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_auth' }} />
      </RunEventsContext.Provider>,
      { wrapper },
    );
    const card = container.querySelector('[data-status]');
    expect(card?.getAttribute('data-status')).toBe('building');
  });

  it('uses border-yellow-500 class when building', () => {
    const state: RunEventsState = {
      runStatus: 'running',
      vertexStatus: new Map([['n1', 'building']]),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
    };
    const { container } = render(
      <RunEventsContext.Provider value={state}>
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_auth' }} />
      </RunEventsContext.Provider>,
      { wrapper },
    );
    const card = container.querySelector('[data-status="building"]');
    expect(card?.className).toContain('border-yellow-500');
  });

  it('defaults to pending status when vertex not in context map', () => {
    const state: RunEventsState = {
      runStatus: 'idle',
      vertexStatus: new Map(),
      vertexErrors: new Map(),
      vertexOutputSummaries: new Map(),
      lastEventId: null,
    };
    const { container } = render(
      <RunEventsContext.Provider value={state}>
        <ComponentNode {...baseProps} data={{ componentId: 'adp.adp_auth' }} />
      </RunEventsContext.Provider>,
      { wrapper },
    );
    const card = container.querySelector('[data-status]');
    expect(card?.getAttribute('data-status')).toBe('pending');
  });

  it('uses ring-2 ring-indigo-200 for selection, not border-indigo-500', () => {
    const { container } = render(
      <ComponentNode {...baseProps} selected={true} data={{ componentId: 'adp.adp_auth' }} />,
      { wrapper },
    );
    const card = container.querySelector('[data-status]');
    expect(card?.className).toContain('ring-2');
    expect(card?.className).toContain('ring-indigo-200');
    expect(card?.className).not.toContain('border-indigo-500');
  });
});
