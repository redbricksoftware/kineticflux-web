import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { RunEventsContext } from './runs/RunEventsContext';
import type { RunEventsState } from './runs/useRunEvents';
import { NodeEditorPanel } from './NodeEditorPanel';

vi.mock('@/api/client', () => ({ client: { get: vi.fn() } }));
vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: () => <div />,
}));
vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));

const manifest: ComponentManifestDTO = {
  componentId: 'x.y',
  vendor: 'x',
  name: 'y',
  displayName: 'Test Component',
  description: '',
  icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION,
  version: 1,

  changelog: [],
  outputs: [],
  inputs: [
    { type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' },
    { type: InputTypeENUM.STRING, name: 'token', displayName: 'Token', advanced: true },
  ],
};

const idleCtx: RunEventsState = {
  runStatus: 'idle',
  vertexStatus: new Map(),
  vertexErrors: new Map(),
  vertexOutputSummaries: new Map(),
  lastEventId: null,
};

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof NodeEditorPanel>> = {},
  ctx: RunEventsState = idleCtx,
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <RunEventsContext.Provider value={ctx}>
        <NodeEditorPanel
          orgId="org-1"
          flowRunId={null}
          nodeId="n1"
          nodeData={{}}
          manifest={manifest}
          edges={[]}
          sseError={undefined}
          outputSummary={undefined}
          onClose={vi.fn()}
          onChange={vi.fn()}
          {...overrides}
        />
      </RunEventsContext.Provider>
    </QueryClientProvider>,
  );
}

describe('NodeEditorPanel', () => {
  it('renders the manifest displayName and nodeId in the header', () => {
    renderPanel();
    expect(screen.getByText('Test Component')).toBeInTheDocument();
    expect(screen.getByText('n1')).toBeInTheDocument();
  });

  it('shows Config tab content by default', () => {
    renderPanel();
    expect(screen.getByText('URL')).toBeInTheDocument();
    expect(screen.queryByText('Token')).not.toBeInTheDocument();
  });

  it('shows Advanced tab when manifest has advanced inputs and switches to it on click', () => {
    renderPanel();
    const advancedBtn = screen.getByRole('button', { name: /Advanced/i });
    fireEvent.click(advancedBtn);
    expect(screen.getByText('Token')).toBeInTheDocument();
  });

  it('hides the Advanced tab when manifest has no advanced inputs', () => {
    renderPanel({
      manifest: {
        ...manifest,
        inputs: [{ type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' }],
      },
    });
    expect(screen.queryByRole('button', { name: /Advanced/i })).toBeNull();
  });

  it('hides the Output tab when there is no active run', () => {
    renderPanel({ flowRunId: null });
    expect(screen.queryByRole('button', { name: /Output/ })).toBeNull();
  });

  it('shows the Output tab when there is an active run + vertex has built status', () => {
    const ctx: RunEventsState = {
      ...idleCtx,
      vertexStatus: new Map([['n1', 'built']]),
    };
    renderPanel(
      { flowRunId: 'fr-1', outputSummary: { keys: ['x'], size: 100 } },
      ctx,
    );
    expect(screen.getByRole('button', { name: /Output/ })).toBeInTheDocument();
  });

  it('honors initialTab when provided', () => {
    const ctx: RunEventsState = {
      ...idleCtx,
      vertexStatus: new Map([['n1', 'failed']]),
    };
    renderPanel(
      {
        flowRunId: 'fr-1',
        sseError: { errorType: 'BoomError', message: 'kaboom' },
        initialTab: 'output',
      },
      ctx,
    );
    expect(screen.getByText('BoomError')).toBeInTheDocument();
  });

  it('calls onClose when the × button is clicked', () => {
    const onClose = vi.fn();
    renderPanel({ onClose });
    fireEvent.click(screen.getByRole('button', { name: /close editor/i }));
    expect(onClose).toHaveBeenCalled();
  });
});
