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

  describe('a DATA input with JSON around variables', () => {
    const show = (type: InputTypeENUM, value: string, more = {}) =>
      render(
        <NodeInputForm
          manifest={{ ...manifest, inputs: [{ type, name: 'body', displayName: 'Body' } as InputDefinitionDTO] }}
          data={{ body: value }}
          organizationId="o"
          onChange={vi.fn()}
          {...more}
        />,
      );

    it('is warned about when it is wrong whatever the variables hold, because publishing refuses it', () => {
      show(InputTypeENUM.DATA, '{"a": {{up.result}} "b": 1}');
      expect(screen.getByRole('status')).toHaveTextContent(/cannot be published.*not valid JSON/i);
    });

    it.each(['{"a": {{up.result}}}', '[INFO] {{up.result}}', '{"a" 1}', '{{'])('is not warned about for %s', (value) => {
      show(InputTypeENUM.DATA, value);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('is not warned about in a text input', () => {
      show(InputTypeENUM.STRING, '{"a": {{up.result}} "b": 1}');
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('is warned about under an edge too, because publishing reads the text all the same', () => {
      show(InputTypeENUM.DATA, '{"a": {{up.result}} "b": 1}', { incomingByInput: new Map([['body', { upstreamLabel: 'A', sourceHandle: 'out', upstreamNodeId: 'a' }]]) });
      expect(screen.getByRole('status')).toBeInTheDocument();
    });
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

  // ── BUG-QA-2: templateExpressions:false ──────────────────────────────────
  // A field that owns its own {{…}} dialect (Handlebars in Template Render,
  // {{key}} in Logger) must not be offered the node-ref picker, and its braces
  // must not be decoded into node-ref chips — the editor was mislabelling
  // Handlebars variables as references to nodes that do not exist.
  describe('templateExpressions:false — no picker, no node-ref chips', () => {
    const bracesManifest: ComponentManifestDTO = {
      ...manifest,
      inputs: [
        { type: InputTypeENUM.STRING, name: 'plain', displayName: 'Plain' },
        { type: InputTypeENUM.STRING, name: 'ownBraces', displayName: 'Own Braces', templateExpressions: false } as InputDefinitionDTO,
      ],
    };

    const pickerProps = {
      nodeId: 'n1',
      allNodes: [{ id: 'n1', type: 'component', data: { componentId: 'x' } }],
      allEdges: [] as Array<{ source: string; target: string }>,
      manifests: new Map([['x', manifest]]) as ReadonlyMap<string, ComponentManifestDTO>,
    };

    function renderForm(data: Record<string, unknown>) {
      return render(
        withQueryClient(
          <NodeInputForm manifest={bracesManifest} data={data} organizationId="o" onChange={vi.fn()} {...pickerProps} />,
        ),
      );
    }

    it('offers the template picker on a normal input but not on a flagged one', () => {
      renderForm({ plain: '', ownBraces: '' });
      const pickers = screen.getAllByRole('button', { name: /insert reference to upstream node output/i });
      // Exactly one picker button — the `plain` row's. The flagged row has none.
      expect(pickers).toHaveLength(1);
      const flaggedRow = document.querySelector('[data-input-name="ownBraces"]');
      expect(flaggedRow).not.toBeNull();
      expect(flaggedRow?.querySelector('button')).toBeNull();
    });

    it('does not decode a flagged input value into node-ref chips', () => {
      renderForm({ plain: '', ownBraces: 'Hello {{name}}' });
      // DecodedPreview renders the referenced node name as a chip; with the
      // opt-out honored the raw literal is all that appears.
      const flaggedRow = document.querySelector('[data-input-name="ownBraces"]');
      expect(flaggedRow?.textContent).not.toContain('name');
    });

    it('NEGATIVE CONTROL: an unflagged input with the same value still decodes into a chip', () => {
      renderForm({ plain: 'Hello {{name}}', ownBraces: '' });
      const plainRow = document.querySelector('[data-input-name="plain"]');
      expect(plainRow?.textContent).toContain('name');
    });
  });

  it('shows the fields and the options that belong to the default of a choice (svc-927-01)', () => {
    const inputs = [
      { type: InputTypeENUM.DROPDOWN, name: 'provider', displayName: 'Provider', options: ['a', 'b'], value: 'b' },
      { type: InputTypeENUM.STRING, name: 'onlyA', displayName: 'Only A', activeWhen: { provider: 'a' } },
      { type: InputTypeENUM.STRING, name: 'onlyB', displayName: 'Only B', activeWhen: { provider: 'b' } },
      { type: InputTypeENUM.DROPDOWN, name: 'model', displayName: 'Model', options: ['a-1'], dependsOn: ['provider'], optionsByDep: { a: ['a-1'], b: ['b-1'] } },
    ] as InputDefinitionDTO[];
    render(withQueryClient(<NodeInputForm manifest={{ ...manifest, inputs }} data={{}} organizationId="o" onChange={vi.fn()} />));
    expect(screen.getByText('Only B')).toBeInTheDocument();
    expect(screen.queryByText('Only A')).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'b-1' })).toBeInTheDocument();
  });

  it('shows what a choice from another step may bring into play, and says when it counts (svc-940-01)', () => {
    const inputs = [
      { type: InputTypeENUM.DROPDOWN, name: 'provider', displayName: 'Provider', options: ['a', 'b'], value: 'b' },
      { type: InputTypeENUM.DROPDOWN, name: 'auth', displayName: 'Auth', options: ['key', 'none'], value: 'key', activeWhen: { provider: 'a' } },
      { type: InputTypeENUM.STRING, name: 'keyName', displayName: 'Key name', activeWhen: { auth: 'key' } },
      { type: InputTypeENUM.STRING, name: 'other', displayName: 'Other', activeWhen: { auth: 'none' } },
    ] as InputDefinitionDTO[];
    const form = (wired: string[]) => withQueryClient(<NodeInputForm manifest={{ ...manifest, inputs }} data={{ provider: 'b' }} organizationId="o" onChange={vi.fn()} incomingByInput={new Map(wired.map((name) => [name, { upstreamLabel: 'Up', sourceHandle: 'out', upstreamNodeId: 'u' }]))} />);
    const { rerender } = render(form([]));
    expect(screen.queryByRole('group', { name: 'Auth' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Counts only/)).not.toBeInTheDocument();
    rerender(form(['provider']));
    expect(screen.getByRole('group', { name: 'Auth' })).toHaveTextContent('Counts only when a run has Provider: a.');
    expect(screen.getByRole('group', { name: 'Key name' })).toHaveTextContent('Counts only when a run has Provider: a.');
    expect(screen.queryByText('Other')).not.toBeInTheDocument();
  });

  it.each([
    [{ frequency: 'minutes', interval: 45 }, /every 45 minutes evenly\. Use one of 1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30\./],
    [{ frequency: 'seconds', interval: 60 }, /every 60 seconds evenly/],
    [{ frequency: 'hourly', interval: 5 }, /every 5 hours evenly\. Use one of 1, 2, 3, 4, 6, 8, 12\./],
    [{ frequency: 'minutes', interval: 15 }, null],
    [{ frequency: 'minutes' }, null],
    [{ interval: 45 }, null],
  ])('warns of a schedule that cannot run evenly (shared-dto-019-01): %j', (data, text) => {
    const schedule = { ...manifest, componentId: 'generic.schedule_trigger', inputs: [
      { type: InputTypeENUM.DROPDOWN, name: 'frequency', displayName: 'Frequency', options: ['seconds', 'minutes', 'hourly', 'daily'], value: 'daily' },
      { type: InputTypeENUM.INTEGER, name: 'interval', displayName: 'Every N', value: 1, advanced: true },
    ] as InputDefinitionDTO[] };
    const { container } = render(withQueryClient(<NodeInputForm manifest={schedule} data={data} organizationId="o" onChange={vi.fn()} />));
    if (text) expect(container).toHaveTextContent(text);
    else expect(container).not.toHaveTextContent('evenly');
  });

  it('warns of a time zone that does not exist, for a schedule (web-910-10)', () => {
    const schedule = { ...manifest, componentId: 'generic.schedule_trigger', inputs: [{ type: InputTypeENUM.STRING, name: 'timezone', displayName: 'Timezone' }] as InputDefinitionDTO[] };
    const form = (m: ComponentManifestDTO, timezone: string) => <NodeInputForm manifest={m} data={{ timezone }} organizationId="o" onChange={vi.fn()} />;
    const { rerender } = render(form(schedule, 'Mars/Olympus'));
    expect(screen.getByText(/Mars\/Olympus is not a time zone/)).toBeInTheDocument();
    for (const ok of [' Europe/Berlin ', '', '  ']) {
      rerender(form(schedule, ok));
      expect(screen.queryByText(/is not a time zone/)).not.toBeInTheDocument();
    }
    rerender(form({ ...schedule, componentId: 'other' }, 'Mars/Olympus'));
    expect(screen.queryByText(/is not a time zone/)).not.toBeInTheDocument();
  });

  it('validates schedule atTime (HH:mm 00:00–23:59) inline', () => {
    const schedule = { ...manifest, componentId: 'generic.schedule_trigger', inputs: [{ type: InputTypeENUM.STRING, name: 'atTime', displayName: 'At time (HH:mm)' }] as InputDefinitionDTO[] };
    const { rerender } = render(<NodeInputForm manifest={schedule} data={{ atTime: '99:99' }} organizationId="o" onChange={vi.fn()} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/valid 24-hour time/i);
    rerender(<NodeInputForm manifest={schedule} data={{ atTime: '09:30' }} organizationId="o" onChange={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('renders Markdown in helper info safely and shows Webhook auth/idempotency note', () => {
    const webhook = {
      ...manifest,
      componentId: 'generic.webhook_trigger',
      inputs: [{ type: InputTypeENUM.STRING, name: 'note', displayName: 'Note', info: 'Send `X-Api-Key` for **polling** <script>alert(1)</script>' }] as InputDefinitionDTO[],
    };
    const { container } = render(<NodeInputForm manifest={webhook} data={{}} organizationId="o" onChange={vi.fn()} />);
    expect(container.querySelector('code')).toHaveTextContent('X-Api-Key');
    expect(container.querySelector('strong')).toHaveTextContent('polling');
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByTestId('webhook-auth-idempotency-note')).toHaveTextContent(/HTTP 401/i);
  });

  it('warns inline for a malformed URL, but not for valid or templated URLs', () => {
    const httpManifest = {
      ...manifest,
      componentId: 'core.http-request',
      inputs: [{ type: InputTypeENUM.STRING, name: 'url', displayName: 'URL', required: true }] as InputDefinitionDTO[],
    };
    const { rerender } = render(
      <NodeInputForm manifest={httpManifest} data={{ url: 'not-a-valid-url' }} organizationId="o" onChange={vi.fn()} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/does not look like a valid URL/i);

    rerender(
      <NodeInputForm manifest={httpManifest} data={{ url: 'https://example.com/{{id}}' }} organizationId="o" onChange={vi.fn()} />,
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    rerender(
      <NodeInputForm manifest={httpManifest} data={{ url: 'https://postman-echo.com/post' }} organizationId="o" onChange={vi.fn()} />,
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
