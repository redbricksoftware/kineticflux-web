/**
 * Unit tests for NodeInputForm — focused on the signing-secret reveal block
 * that is rendered for connector webhook triggers (ADP, Slack Events) that
 * declare webhookSignature: true and have NO apiKey canvas input.
 *
 * The generic webhook_trigger keeps its existing apiKey-input reveal path and
 * is verified NOT to render the dedicated signing-secret block.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { NodeInputForm } from '../nodes/NodeInputForm';
import { WebhookSecretCacheProvider } from '@/canvas/WebhookSecretCacheProvider';
import { useWebhookSecretCache } from '@/canvas/WebhookSecretCacheContext';
import { useFlow } from '@/api/flows/useFlow';

// ---------------------------------------------------------------------------
// Module mocks — prevent network + react-query infra from firing
// ---------------------------------------------------------------------------

vi.mock('@/api/flows/useFlow', () => ({
  useFlow: vi.fn(),
}));

vi.mock('@/api/triggers', async (original) => ({
  ...(await original<object>()),
  // Triggers whose secret kineticflux makes. Those of a vendor: SigningSecretBlock.test.tsx.
  useFlowTriggers: () => ({ data: [{ triggerId: 't1', vertexId: 'v1', config: {} }] }),
  useRotateWebhookSecret: vi.fn(() => ({
    mutate: vi.fn(),
    isPending: false,
  })),
  useRotatePollingSecret: vi.fn(() => ({
    mutate: vi.fn(),
    isPending: false,
  })),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeManifest(overrides: Partial<ComponentManifestDTO> & { inputs?: ComponentManifestDTO['inputs'] }): ComponentManifestDTO {
  return {
    componentId: 'generic.schedule_trigger',
    name: 'schedule_trigger',
    displayName: 'Schedule Trigger',
    description: '',
    category: 'TRIGGER',
    inputs: [],
    outputs: [],
    version: 1,
    ...overrides,
  } as ComponentManifestDTO;
}

function wrap(ui: ReactNode): ReactNode {
  return (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WebhookSecretCacheProvider>
        {ui}
      </WebhookSecretCacheProvider>
    </QueryClientProvider>
  );
}

/**
 * Renders NodeInputForm inside the full provider stack.
 * Returns a helper to seed the webhook secret cache AFTER the initial render,
 * so tests can call `await seedSecret(vertexId, plaintext)` to inject a value.
 */
function renderInForm(
  manifest: ComponentManifestDTO,
  opts: { nodeId?: string; flowId?: string } = {},
) {
  // Capture the cache API for seeding via a sibling component rendered inside
  // the same provider tree.
  let cacheApi: ReturnType<typeof useWebhookSecretCache> | null = null;

  function CacheCapture() {
    cacheApi = useWebhookSecretCache();
    return null;
  }

  const result = render(wrap(
    <>
      <CacheCapture />
      <NodeInputForm
        manifest={manifest}
        data={{}}
        organizationId="org1"
        nodeId={opts.nodeId}
        flowId={opts.flowId}
        onChange={() => {}}
      />
    </>,
  ));

  return {
    ...result,
    seedSecret: (vertexId: string, plaintext: string) => {
      act(() => { cacheApi!.setSigning(vertexId, plaintext); });
    },
  };
}

function mockFlowWithVertex(vertexId: string) {
  (useFlow as ReturnType<typeof vi.fn>).mockReturnValue({
    data: {
      draftVersion: {
        data: {
          nodes: [{ id: vertexId, type: 'component', position: { x: 0, y: 0 }, data: {} }],
          edges: [],
          viewport: { x: 0, y: 0, zoom: 1 },
        },
      },
    },
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('NodeInputForm — signing-secret reveal block', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('renders a signing-secret reveal block for a connector webhook trigger', async () => {
    mockFlowWithVertex('v1');

    const manifest = makeManifest({
      componentId: 'adp.adp_trigger',
      name: 'adp_trigger',
      webhookSignature: true,
      inputs: [{ name: 'event_types', type: 'array', displayName: 'Event Types' } as unknown as ComponentManifestDTO['inputs'][number]],
    });

    const { seedSecret } = renderInForm(manifest, { nodeId: 'v1', flowId: 'f1' });

    // Seed the cache after initial render (simulates what Save / RotateApiKeyButton does)
    seedSecret('v1', 'sig-123');

    // The signed-secret textarea should now show the value.
    // Use getByRole('textbox') to target the textarea specifically — InputRow also
    // has an accessible name "Signing secret" via aria-labelledby, so getByLabelText
    // would find two elements (the group div + the textarea).
    expect(await screen.findByRole('textbox', { name: /signing secret/i })).toHaveValue('•••••••');
    await act(async () => {
      screen.getByRole('button', { name: /show secret/i }).click();
    });
    expect(screen.getByRole('textbox', { name: /signing secret/i })).toHaveValue('sig-123');
    expect(screen.getByRole('button', { name: /rotate/i })).toBeInTheDocument();
  });

  it('does not render a signing-secret block for a non-signature trigger', () => {
    const manifest = makeManifest({ componentId: 'generic.schedule_trigger', inputs: [] });
    renderInForm(manifest, { nodeId: 'v1', flowId: 'f1' });
    expect(screen.queryByRole('textbox', { name: /signing secret/i })).toBeNull();
  });

  it('does not render the dedicated signing-secret block for generic.webhook_trigger (has apiKey input)', async () => {
    mockFlowWithVertex('v1');
    // generic.webhook_trigger uses the apiKey-input reveal path, not the dedicated block
    const manifest = makeManifest({
      componentId: 'generic.webhook_trigger',
      name: 'webhook_trigger',
      webhookSignature: true,
      inputs: [{ name: 'apiKey', type: 'multilineString', displayName: 'API Key' } as unknown as ComponentManifestDTO['inputs'][number]],
    });
    const { seedSecret } = renderInForm(manifest, { nodeId: 'v1', flowId: 'f1' });
    // Seed the cache to make the apiKey-reveal path active
    seedSecret('v1', 'sig-456');
    // The generic trigger has apiKey input — the dedicated block must NOT render
    expect(screen.queryByTestId('signing-secret-block')).toBeNull();
    // But the Rotate button from the apiKey-input path MUST render
    // (if webhookSignature is ever dropped from generic.webhook_trigger, this assertion will fail)
    expect(await screen.findByRole('button', { name: /rotate/i })).toBeInTheDocument();
  });
});
