import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import type * as XyflowReact from '@xyflow/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { FlowComponentDriftDTO } from '@kineticflux/shared-dto/components/component-drift.dto';
import { UpdateComponentsModal } from './UpdateComponentsModal';

const manifestX: ComponentManifestDTO = {
  componentId: 'test.x',
  vendor: 'test',
  name: 'x',
  displayName: 'Test X',
  description: '',
  icon: '',
  category: ComponentCategoryENUM.LOGIC,
  kind: ComponentKindENUM.ACTION,
  version: 2,
  changelog: [],
  inputs: [],
  outputs: [],
};

vi.mock('../Palette/useTranslatedManifests', () => ({
  useTranslatedManifests: () => new Map([['test.x', manifestX]]),
}));

vi.mock('@xyflow/react', async () => {
  const actual = await vi.importActual<typeof XyflowReact>('@xyflow/react');
  return {
    ...actual,
    useReactFlow: () => ({
      getNodes: () => [
        {
          id: 'v1',
          type: 'component',
          position: { x: 0, y: 0 },
          data: { componentId: 'test.x', componentVersion: 1 },
        },
      ],
      setNodes: vi.fn(),
    }),
  };
});

const drift: FlowComponentDriftDTO = {
  flowVersionId: 'fv',
  computedAt: 'now',
  drift: [
    {
      vertexId: 'v1',
      componentId: 'test.x',
      stampedVersion: 1,
      liveVersion: 2,
      hasBreaking: false,
      entries: [
        { version: 2, breaking: false, summary: 'added retries', releasedAt: '2026-05-15' },
      ],
    },
  ],
};

function wrap() {
  const qc = new QueryClient();
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <ReactFlowProvider>{children}</ReactFlowProvider>
    </QueryClientProvider>
  );
}

describe('UpdateComponentsModal', () => {
  it('renders the drift row and the changelog detail', () => {
    render(<UpdateComponentsModal drift={drift} onClose={() => {}} />, {
      wrapper: wrap(),
    });
    expect(screen.getByRole('dialog', { name: /update components/i })).toBeInTheDocument();
    expect(screen.getAllByText(/v1 → v2/).length).toBeGreaterThan(0);
    expect(screen.getByText(/added retries/)).toBeInTheDocument();
  });

  it('calls onClose on Cancel', () => {
    const onClose = vi.fn();
    render(<UpdateComponentsModal drift={drift} onClose={onClose} />, {
      wrapper: wrap(),
    });
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onClose on the close (X) button', () => {
    const onClose = vi.fn();
    render(<UpdateComponentsModal drift={drift} onClose={onClose} />, {
      wrapper: wrap(),
    });
    fireEvent.click(screen.getByRole('button', { name: /close/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows "all up to date" when drift is empty', () => {
    render(
      <UpdateComponentsModal drift={{ ...drift, drift: [] }} onClose={() => {}} />,
      { wrapper: wrap() },
    );
    expect(screen.getByText(/all components up to date/i)).toBeInTheDocument();
  });

  it('calls onUpgraded when upgrading a vertex', () => {
    const onUpgraded = vi.fn();
    render(
      <UpdateComponentsModal drift={drift} onClose={() => {}} onUpgraded={onUpgraded} />,
      { wrapper: wrap() },
    );
    fireEvent.click(screen.getByRole('button', { name: /upgrade this vertex/i }));
    expect(onUpgraded).toHaveBeenCalled();
  });
});
