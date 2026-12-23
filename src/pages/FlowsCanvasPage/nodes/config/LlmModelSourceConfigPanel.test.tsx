import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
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

/** A published FOCUS tier-version that can serve every capability, for a given version string. */
function capableFocusTier(version: string) {
  return {
    tierKey: TierKeyENUM.FOCUS,
    version,
    servableCapabilities: {
      maxContextTokens: 100000,
      supportsToolCalling: true,
      supportsStructuredOutput: true,
      supportsStreaming: true,
      supportsVision: false,
    },
    slaProfile: { targetLatencyP50Ms: 500, targetLatencyP95Ms: 2000 },
  };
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

  // IMPORTANT-2 (Flux B final whole-branch review): svc's org-facing proxy
  // always masks each rate-card row's reference identity — these fixtures
  // reflect the masked shape orgs actually receive (provider: 'kineticflux',
  // modelSlug: 'kf-tier:<tierKey> <version>'), not the real vendor/model a
  // platform admin would see on the separate FluxPricingPage authoring UI.
  it('renders published rate-card rows for the selected tier', () => {
    usePublishedTiersMock.mockReturnValue({ data: { items: [capableFocusTier('1')], nextCursor: null } });
    useCreditRateCardMock.mockReturnValue({
      data: {
        items: [
          { tierKey: TierKeyENUM.FOCUS, version: '1', provider: 'kineticflux', modelSlug: 'kf-tier:FOCUS 1', inPerCredit: 100, outPerCredit: 25, cacheReadPerCredit: 500, cacheWritePerCredit: 125 },
          { tierKey: TierKeyENUM.SWIFT, version: '1', provider: 'kineticflux', modelSlug: 'kf-tier:SWIFT 1', inPerCredit: 200, outPerCredit: 50, cacheReadPerCredit: 1000, cacheWritePerCredit: 250 },
        ],
      },
    });

    renderPanel({ modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' });

    expect(screen.getByText('kf-tier:FOCUS 1')).toBeInTheDocument();
    expect(screen.queryByText('kf-tier:SWIFT 1')).not.toBeInTheDocument();
  });

  it('rate card: with no versionPin, shows only the latest published version\'s rows — not a blend with superseded siblings', () => {
    // token-svc's publish semantics allow multiple PUBLISHED versions of the
    // same tier to coexist (publish never retires siblings) — FOCUS 1 and 2
    // are both published here, different rates (the masked modelSlug now
    // encodes version, so this no longer exercises "same modelSlug, different
    // version" — the row-count + rate-value assertions below still catch a
    // filter regression that blends the two versions together).
    usePublishedTiersMock.mockReturnValue({
      data: { items: [capableFocusTier('1'), capableFocusTier('2')], nextCursor: null },
    });
    useCreditRateCardMock.mockReturnValue({
      data: {
        items: [
          { tierKey: TierKeyENUM.FOCUS, version: '1', provider: 'kineticflux', modelSlug: 'kf-tier:FOCUS 1', inPerCredit: 100, outPerCredit: 25, cacheReadPerCredit: 500, cacheWritePerCredit: 125 },
          { tierKey: TierKeyENUM.FOCUS, version: '2', provider: 'kineticflux', modelSlug: 'kf-tier:FOCUS 2', inPerCredit: 150, outPerCredit: 40, cacheReadPerCredit: 600, cacheWritePerCredit: 150 },
        ],
      },
    });

    renderPanel({ modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' });

    // Exactly one data row (header + 1), and it's the LATEST (version 2) rate.
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('150')).toBeInTheDocument();
    expect(screen.queryByText('100')).not.toBeInTheDocument();
  });

  // IMPORTANT-1 (Flux B final whole-branch review): runner's LlmComponent
  // .loadOptions returns [] for every input except 'model', so the versionPin
  // input's `loadOptions: { source: 'svc' }` declaration is a dead path — the
  // dropdown could never populate. Fixed web-only: the panel now feeds
  // versionPin options from usePublishedTiers directly, bypassing loadOptions.
  it('IMPORTANT-1: version dropdown lists the published versions for the selected tier (newest first), plus "latest"', () => {
    usePublishedTiersMock.mockReturnValue({
      data: { items: [capableFocusTier('1'), capableFocusTier('2')], nextCursor: null },
    });

    renderPanel({ modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' });

    const select = within(screen.getByTestId('llm-tier-version-pin')).getByRole('combobox') as HTMLSelectElement;
    const optionValues = Array.from(select.options).map((o) => o.value);
    expect(optionValues).toEqual(['', '2', '1']);
  });

  it('IMPORTANT-1: version dropdown excludes versions published for OTHER tiers', () => {
    usePublishedTiersMock.mockReturnValue({
      data: {
        items: [capableFocusTier('1'), { ...capableFocusTier('9'), tierKey: TierKeyENUM.DEEP }],
        nextCursor: null,
      },
    });

    renderPanel({ modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' });

    const select = within(screen.getByTestId('llm-tier-version-pin')).getByRole('combobox') as HTMLSelectElement;
    const optionValues = Array.from(select.options).map((o) => o.value);
    expect(optionValues).toEqual(['', '1']);
  });

  it('IMPORTANT-1: selecting a version in the dropdown writes versionPin via onChange', () => {
    usePublishedTiersMock.mockReturnValue({
      data: { items: [capableFocusTier('1'), capableFocusTier('2')], nextCursor: null },
    });

    const onChange = renderPanel({ modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '' });
    const select = within(screen.getByTestId('llm-tier-version-pin')).getByRole('combobox');

    fireEvent.change(select, { target: { value: '2' } });

    expect(onChange).toHaveBeenCalledWith('versionPin', '2');
  });

  it('IMPORTANT-1: selecting "latest" writes an empty versionPin', () => {
    usePublishedTiersMock.mockReturnValue({
      data: { items: [capableFocusTier('1'), capableFocusTier('2')], nextCursor: null },
    });

    const onChange = renderPanel({ modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '2' });
    const select = within(screen.getByTestId('llm-tier-version-pin')).getByRole('combobox');

    fireEvent.change(select, { target: { value: '' } });

    expect(onChange).toHaveBeenCalledWith('versionPin', '');
  });

  it('rate card: with versionPin set, shows only that pinned version\'s rows', () => {
    usePublishedTiersMock.mockReturnValue({
      data: { items: [capableFocusTier('1'), capableFocusTier('2')], nextCursor: null },
    });
    useCreditRateCardMock.mockReturnValue({
      data: {
        items: [
          { tierKey: TierKeyENUM.FOCUS, version: '1', provider: 'kineticflux', modelSlug: 'kf-tier:FOCUS 1', inPerCredit: 100, outPerCredit: 25, cacheReadPerCredit: 500, cacheWritePerCredit: 125 },
          { tierKey: TierKeyENUM.FOCUS, version: '2', provider: 'kineticflux', modelSlug: 'kf-tier:FOCUS 2', inPerCredit: 150, outPerCredit: 40, cacheReadPerCredit: 600, cacheWritePerCredit: 150 },
        ],
      },
    });

    renderPanel({ modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '1' });

    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.queryByText('150')).not.toBeInTheDocument();
  });

  describe('a pinned version (web-042-03, web-043-01)', () => {
    const pinned = { modelSource: ModelSourceENUM.KF_TIER, tier: TierKeyENUM.FOCUS, versionPin: '2' };
    const select = () => screen.getByRole('combobox', { name: 'Version' });

    it('stays while the published tiers are not known: they load, or could not be read', () => {
      usePublishedTiersMock.mockReturnValue({ data: undefined });
      const onNormalize = vi.fn();
      const onChange = renderPanel(pinned, { onNormalize });
      expect(onNormalize).not.toHaveBeenCalled();
      expect(onChange).not.toHaveBeenCalled();
      expect(select()).toHaveValue('2');
    });

    it('stays in a canvas that is only looked at', () => {
      const onNormalize = vi.fn();
      renderPanel(pinned, { onNormalize, readOnly: true });
      expect(onNormalize).not.toHaveBeenCalled();
      expect(select()).toHaveValue('2');
    });

    it('goes when the version is not published any more', () => {
      usePublishedTiersMock.mockReturnValue({ data: { items: [capableFocusTier('3')], nextCursor: null } });
      const onNormalize = vi.fn();
      renderPanel(pinned, { onNormalize });
      expect(onNormalize).toHaveBeenCalledWith('versionPin', '');
    });
  });
});
