import type { ReactElement } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import { NodeInputForm } from './NodeInputForm';

function withQueryClient(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

vi.mock('@/components/SecretPicker/SecretPicker', () => ({
  SecretPicker: () => <div data-testid="secret-picker" />,
}));

vi.mock('@/api/secret-refs/useSecretRefs', () => ({
  useCreateSecretRef: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false }),
  useSecretRefs: () => ({ data: [], isLoading: false }),
}));

const manifest: ComponentManifestDTO = {
  componentId: 'x', vendor: 'v', name: 'x', displayName: 'X', description: '', icon: '',
  category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION, version: 1,
 changelog: [],
  inputs: [
    { type: InputTypeENUM.STRING, name: 'inline', displayName: 'Inline', required: true },
    { type: InputTypeENUM.STRING, name: 'adv', displayName: 'Adv', advanced: true },
    { type: InputTypeENUM.HANDLE, name: 'h', displayName: 'H', accepts: 'X' },
  ],
  outputs: [],
};

describe('NodeInputForm', () => {
  it('renders non-advanced inputs including HANDLE inputs (HANDLE row has no editor, just a label)', () => {
    render(<NodeInputForm manifest={manifest} data={{ inline: '', adv: '' }} organizationId="o" onChange={vi.fn()} />);
    expect(screen.getByText('Inline')).toBeInTheDocument();
    // Advanced inputs are still hidden
    expect(screen.queryByText('Adv')).not.toBeInTheDocument();
    // HANDLE inputs now render as a row (the handle dot is supplied by ComponentNode, not NodeInputForm)
    expect(screen.getByText('H')).toBeInTheDocument();
  });
  it('marks required inputs with *', () => {
    render(<NodeInputForm manifest={manifest} data={{}} organizationId="o" onChange={vi.fn()} />);
    expect(screen.getByLabelText(/required/i)).toBeInTheDocument();
  });
  it('renders connected badge instead of editor when incomingByInput has entry for that input', () => {
    const incoming = new Map([
      ['inline', { upstreamLabel: 'Node A', sourceHandle: 'out', upstreamNodeId: 'a1' }],
    ]);
    render(
      <NodeInputForm
        manifest={manifest}
        data={{ inline: '' }}
        organizationId="o"
        onChange={vi.fn()}
        incomingByInput={incoming}
      />,
    );
    expect(screen.getByText(/from Node A\.out/i)).toBeInTheDocument();
  });

  it('hides connector auth-tagged inputs from the node form', () => {
    render(
      <NodeInputForm
        manifest={{
          ...manifest,
          inputs: [
            {
              type: InputTypeENUM.SECRET,
              name: 'botToken',
              displayName: 'Authentication',
              required: true,
              auth: { scope: 'connector', fieldKey: 'botToken' },
            } as InputDefinitionDTO,
            { type: InputTypeENUM.STRING, name: 'channel', displayName: 'Channel', required: true },
          ],
        }}
        data={{ botToken: 'sec-1' }}
        organizationId="o"
        onChange={vi.fn()}
      />,
    );

    expect(screen.queryByText('Authentication')).not.toBeInTheDocument();
    expect(screen.getByText('Channel')).toBeInTheDocument();
    expect(screen.queryByTestId('secret-picker')).not.toBeInTheDocument();
  });

  describe('input-level activeWhen — hides inactive rows', () => {
    const gatedManifest: ComponentManifestDTO = {
      ...manifest,
      inputs: [
        { type: InputTypeENUM.DROPDOWN, name: 'provider', displayName: 'Provider', options: ['anthropic', 'openai'], required: true },
        {
          type: InputTypeENUM.CONNECTOR_INSTANCE,
          name: 'anthropicCredential',
          displayName: 'Anthropic Credential',
          vendor: 'anthropic',
          required: true,
          dependsOn: ['provider'],
          activeWhen: { provider: 'anthropic' },
        } as InputDefinitionDTO,
        {
          type: InputTypeENUM.CONNECTOR_INSTANCE,
          name: 'openaiCredential',
          displayName: 'OpenAI Credential',
          vendor: 'openai',
          required: true,
          dependsOn: ['provider'],
          activeWhen: { provider: 'openai' },
        } as InputDefinitionDTO,
      ],
    };

    it('shows the matching-provider credential row and hides the others', () => {
      render(
        withQueryClient(<NodeInputForm manifest={gatedManifest} data={{ provider: 'anthropic' }} organizationId="o" onChange={vi.fn()} />),
      );
      expect(screen.getByText('Anthropic Credential')).toBeInTheDocument();
      expect(screen.queryByText('OpenAI Credential')).not.toBeInTheDocument();
    });

    it('flips visibility when the gating value changes', () => {
      const { rerender } = render(
        withQueryClient(<NodeInputForm manifest={gatedManifest} data={{ provider: 'anthropic' }} organizationId="o" onChange={vi.fn()} />),
      );
      expect(screen.getByText('Anthropic Credential')).toBeInTheDocument();
      expect(screen.queryByText('OpenAI Credential')).not.toBeInTheDocument();
      rerender(
        withQueryClient(<NodeInputForm manifest={gatedManifest} data={{ provider: 'openai' }} organizationId="o" onChange={vi.fn()} />),
      );
      expect(screen.queryByText('Anthropic Credential')).not.toBeInTheDocument();
      expect(screen.getByText('OpenAI Credential')).toBeInTheDocument();
    });

    it('hides all gated rows when the gating value is missing', () => {
      render(
        withQueryClient(<NodeInputForm manifest={gatedManifest} data={{}} organizationId="o" onChange={vi.fn()} />),
      );
      expect(screen.getByText('Provider')).toBeInTheDocument();
      expect(screen.queryByText('Anthropic Credential')).not.toBeInTheDocument();
      expect(screen.queryByText('OpenAI Credential')).not.toBeInTheDocument();
    });
  });
});
