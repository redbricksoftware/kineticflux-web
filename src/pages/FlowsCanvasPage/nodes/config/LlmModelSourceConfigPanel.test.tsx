import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { ModelSourceENUM } from '@kineticflux/shared-dto/enums/modelSource.enum';
import { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';
import { LlmModelSourceConfigPanel } from './LlmModelSourceConfigPanel';

const usePublishedTiersMock = vi.fn();
const useCreditRateCardMock = vi.fn();

vi.mock('@/api/tiers/useTierRegistry', () => ({
  usePublishedTiers: (orgId: string | undefined) => usePublishedTiersMock(orgId),
  useCreditRateCard: (orgId: string | undefined) => useCreditRateCardMock(orgId),
}));

// Mirrors runner's llm.component.ts inputDefinitions shape closely enough to
// exercise the activeWhen-driven show/hide + the bespoke rate-card/error
// blocks — not a literal copy (web cannot import runner).
const llmInputs: InputDefinitionDTO[] = [
  {
    type: InputTypeENUM.TAB,
    name: 'modelSource',
    displayName: 'Model source',
    options: [ModelSourceENUM.KF_TIER, ModelSourceENUM.BYO],
    value: ModelSourceENUM.KF_TIER,
  },
  {
    type: InputTypeENUM.DROPDOWN,
    name: 'tier',
    displayName: 'Capability tier',
    options: Object.values(TierKeyENUM),
    value: TierKeyENUM.FOCUS,
    activeWhen: { modelSource: ModelSourceENUM.KF_TIER },
  },
  {
    type: InputTypeENUM.DROPDOWN,
    name: 'versionPin',
    displayName: 'Version',
    options: [],
    required: false,
    activeWhen: { modelSource: ModelSourceENUM.KF_TIER },
  },
  {
    type: InputTypeENUM.DROPDOWN,
    name: 'provider',
    displayName: 'Provider',
    options: ['anthropic', 'openai'],
    value: 'anthropic',
    activeWhen: { modelSource: ModelSourceENUM.BYO },
  },
  {
    type: InputTypeENUM.DROPDOWN,
    name: 'model',
    displayName: 'Model',
    options: ['claude-x'],
    value: 'claude-x',
    activeWhen: { modelSource: ModelSourceENUM.BYO },
  },
  {
    type: InputTypeENUM.CONNECTOR_INSTANCE,
    name: 'anthropicCredential',
    displayName: 'Anthropic Credential',
    vendor: 'anthropic',
    required: true,
    activeWhen: { modelSource: ModelSourceENUM.BYO, provider: 'anthropic' },
  },
];

function makeManifest(): ComponentManifestDTO {
  return {
    componentId: 'kineticflux.llm',
    vendor: 'kineticflux',
    name: 'llm',
    displayName: 'Language Model',
    description: '',
    icon: 'Brain',
    category: ComponentCategoryENUM.AGENT,
    kind: ComponentKindENUM.ACTION,
    version: 3,
    changelog: [],
    inputs: llmInputs,
    outputs: [],
  } as ComponentManifestDTO;
}

function renderPanel(
  data: Record<string, unknown>,
  extra: Partial<React.ComponentProps<typeof LlmModelSourceConfigPanel>> = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <LlmModelSourceConfigPanel
        manifest={makeManifest()}
        data={data}
        organizationId="org-1"
        nodeId="llm-1"
        onChange={onChange}
        {...extra}
      />
    </QueryClientProvider>,
  );
  return onChange;
}

describe('LlmModelSourceConfigPanel', () => {
  beforeEach(() => {
    usePublishedTiersMock.mockReset().mockReturnValue({ data: { items: [], nextCursor: null } });
    useCreditRateCardMock.mockReset().mockReturnValue({ data: { items: [] } });
  });

  it('KF_TIER: shows tier picker + version pin + rate-card block, hides provider/model/credential', () => {
    renderPanel({ modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' });

    expect(screen.getByText('Capability tier')).toBeInTheDocument();
    expect(screen.getByText('Version')).toBeInTheDocument();
    expect(screen.getByTestId('llm-tier-rate-card')).toBeInTheDocument();

    expect(screen.queryByText('Provider')).not.toBeInTheDocument();
    expect(screen.queryByText('Model')).not.toBeInTheDocument();
    expect(screen.queryByText('Anthropic Credential')).not.toBeInTheDocument();
  });

  it('BYO: shows provider/model/credential, hides tier controls + rate card', () => {
    renderPanel({ modelSource: ModelSourceENUM.BYO, provider: 'anthropic', model: 'claude-x' });

    expect(screen.getByText('Provider')).toBeInTheDocument();
    expect(screen.getByText('Model')).toBeInTheDocument();
    expect(screen.getByText('Anthropic Credential')).toBeInTheDocument();

    expect(screen.queryByText('Capability tier')).not.toBeInTheDocument();
    expect(screen.queryByText('Version')).not.toBeInTheDocument();
    expect(screen.queryByTestId('llm-tier-rate-card')).not.toBeInTheDocument();
  });

  it('renders an inline capability error when the selected tier cannot serve a statically-wired tools need', () => {
    usePublishedTiersMock.mockReturnValue({
      data: {
        items: [
          {
            tierKey: TierKeyENUM.FOCUS,
            version: '1',
            servableCapabilities: {
              maxContextTokens: 100000,
              supportsToolCalling: false,
              supportsStructuredOutput: true,
              supportsStreaming: true,
              supportsVision: false,
            },
            slaProfile: { targetLatencyP50Ms: 500, targetLatencyP95Ms: 2000 },
          },
        ],
        nextCursor: null,
      },
    });

    const agentManifest = {
      componentId: 'kineticflux.agent',
      inputs: [
        { type: InputTypeENUM.HANDLE, name: 'llm', displayName: 'Language Model', accepts: 'LlmClient' },
        { type: InputTypeENUM.HANDLE, name: 'tools', displayName: 'Tools', accepts: 'Tool[]' },
      ],
    } as unknown as ComponentManifestDTO;

    const manifestsById = new Map<string, ComponentManifestDTO>([['kineticflux.agent', agentManifest]]);
    const allNodes = [
      { id: 'llm-1', data: { componentId: 'kineticflux.llm' } },
      { id: 'agent-1', data: { componentId: 'kineticflux.agent' } },
      { id: 'toolset-1', data: { componentId: 'kineticflux.connector_toolset' } },
    ];
    const allEdges = [
      { source: 'llm-1', target: 'agent-1', sourceHandle: 'llm', targetHandle: 'llm' },
      { source: 'toolset-1', target: 'agent-1', sourceHandle: 'toolset', targetHandle: 'tools' },
    ];

    renderPanel(
      { modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' },
      {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- xyflow Node/Edge test fixtures; shape-compatible subset only
        allNodes: allNodes as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- xyflow Node/Edge test fixtures; shape-compatible subset only
        allEdges: allEdges as any,
        manifestsById,
      },
    );

    expect(screen.getByTestId('llm-tier-capability-error')).toBeInTheDocument();
  });

  it('does not render a capability error when the selected tier can serve every statically-wired need', () => {
    usePublishedTiersMock.mockReturnValue({
      data: {
        items: [
          {
            tierKey: TierKeyENUM.FOCUS,
            version: '1',
            servableCapabilities: {
              maxContextTokens: 100000,
              supportsToolCalling: true,
              supportsStructuredOutput: true,
              supportsStreaming: true,
              supportsVision: false,
            },
            slaProfile: { targetLatencyP50Ms: 500, targetLatencyP95Ms: 2000 },
          },
        ],
        nextCursor: null,
      },
    });

    const agentManifest = {
      componentId: 'kineticflux.agent',
      inputs: [
        { type: InputTypeENUM.HANDLE, name: 'llm', displayName: 'Language Model', accepts: 'LlmClient' },
        { type: InputTypeENUM.HANDLE, name: 'tools', displayName: 'Tools', accepts: 'Tool[]' },
      ],
    } as unknown as ComponentManifestDTO;

    const manifestsById = new Map<string, ComponentManifestDTO>([['kineticflux.agent', agentManifest]]);
    const allNodes = [
      { id: 'llm-1', data: { componentId: 'kineticflux.llm' } },
      { id: 'agent-1', data: { componentId: 'kineticflux.agent' } },
      { id: 'toolset-1', data: { componentId: 'kineticflux.connector_toolset' } },
    ];
    const allEdges = [
      { source: 'llm-1', target: 'agent-1', sourceHandle: 'llm', targetHandle: 'llm' },
      { source: 'toolset-1', target: 'agent-1', sourceHandle: 'toolset', targetHandle: 'tools' },
    ];

    renderPanel(
      { modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' },
      {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- xyflow Node/Edge test fixtures; shape-compatible subset only
        allNodes: allNodes as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- xyflow Node/Edge test fixtures; shape-compatible subset only
        allEdges: allEdges as any,
        manifestsById,
      },
    );

    expect(screen.queryByTestId('llm-tier-capability-error')).not.toBeInTheDocument();
  });

  it('renders published rate-card rows for the selected tier', () => {
    useCreditRateCardMock.mockReturnValue({
      data: {
        items: [
          { tierKey: TierKeyENUM.FOCUS, version: '1', provider: 'anthropic', modelSlug: 'claude-x', inPerCredit: 100, outPerCredit: 25, cacheReadPerCredit: 500, cacheWritePerCredit: 125 },
          { tierKey: TierKeyENUM.SWIFT, version: '1', provider: 'anthropic', modelSlug: 'claude-y', inPerCredit: 200, outPerCredit: 50, cacheReadPerCredit: 1000, cacheWritePerCredit: 250 },
        ],
      },
    });

    renderPanel({ modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' });

    expect(screen.getByText('claude-x')).toBeInTheDocument();
    expect(screen.queryByText('claude-y')).not.toBeInTheDocument();
  });
});
