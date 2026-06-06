import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import { ConnectorToolsetConfigPanel } from './ConnectorToolsetConfigPanel';

vi.mock('../../../api/connectors/useConnectorInstances', () => ({
  useConnectorInstances: () => ({
    data: [
      {
        connectorInstanceId: 'ci-1',
        name: 'Acme Slack',
        connectorVendor: 'slack',
        connectorId: 'conn-1',
        organizationId: 'org-1',
        connectorDisplayName: 'Slack',
        connectorIcon: 'slack',
        connectorStatus: 'GA',
        connectorAllowedAuthTypes: ['BOT_TOKEN'],
        secretRefId: null,
        authType: null,
        enabled: true,
        lastUsedAt: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        createdBy: null,
        environment: 'PRODUCTION',
        lastTestStatus: null,
        lastTestedAt: null,
        metadata: null,
      },
    ],
  }),
}));

function makeManifest(partial: Partial<ComponentManifestDTO>): ComponentManifestDTO {
  return {
    componentId: `${partial.vendor ?? 'slack'}.${partial.name ?? 'post_message'}`,
    vendor: 'slack',
    name: 'post_message',
    displayName: 'Post Message',
    description: '',
    icon: '',
    category: ComponentCategoryENUM.CONNECTOR,
    kind: ComponentKindENUM.ACTION,
    version: 1,
    changelog: [],
    inputs: [],
    outputs: [],
    toolEligible: true,
    mutating: true,
    ...partial,
  } as ComponentManifestDTO;
}

function renderPanel(data: Record<string, unknown>, onChange = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const manifestsById = new Map<string, ComponentManifestDTO>([
    [
      'slack.post_message',
      makeManifest({
        vendor: 'slack',
        name: 'post_message',
        displayName: 'Post Message',
        mutating: true,
        toolEligible: true,
      }),
    ],
    [
      'slack.list_channels',
      makeManifest({
        vendor: 'slack',
        name: 'list_channels',
        displayName: 'List Channels',
        mutating: false,
        toolEligible: true,
      }),
    ],
  ]);
  render(
    <QueryClientProvider client={qc}>
      <ConnectorToolsetConfigPanel
        data={data}
        organizationId="org-1"
        onChange={onChange}
        manifestsById={manifestsById}
      />
    </QueryClientProvider>,
  );
  return onChange;
}

describe('ConnectorToolsetConfigPanel', () => {
  it('lists tool-eligible actions with read/write badges once a vendor is chosen', () => {
    renderPanel({ vendor: 'slack', connectorInstanceId: 'ci-1', actions: [] });
    expect(screen.getByText('Post Message')).toBeInTheDocument();
    expect(screen.getByText('List Channels')).toBeInTheDocument();
    // mutating:true → write badge; mutating:false → read badge
    expect(screen.getByText('write')).toBeInTheDocument();
    expect(screen.getByText('read')).toBeInTheDocument();
  });

  it('emits an updated actions array when an action is checked', () => {
    const onChange = renderPanel({ vendor: 'slack', connectorInstanceId: 'ci-1', actions: [] });
    // Both actions render as checkboxes — click the first one
    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThan(0);
    fireEvent.click(checkboxes[0]!);
    expect(onChange).toHaveBeenCalledWith(
      'actions',
      expect.arrayContaining([
        expect.objectContaining({ componentName: expect.any(String) }),
      ]),
    );
  });

  it('does not show action list when no vendor is selected', () => {
    renderPanel({ vendor: '', connectorInstanceId: '', actions: [] });
    expect(screen.queryByText('Post Message')).not.toBeInTheDocument();
    expect(screen.queryByText('List Channels')).not.toBeInTheDocument();
  });

  it('resets connectorInstanceId and actions when vendor changes', () => {
    const onChange = renderPanel({ vendor: '', connectorInstanceId: '', actions: [] });
    const vendorSelect = screen.getByRole('combobox');
    fireEvent.change(vendorSelect, { target: { value: 'slack' } });
    expect(onChange).toHaveBeenCalledWith('vendor', 'slack');
    expect(onChange).toHaveBeenCalledWith('connectorInstanceId', '');
    expect(onChange).toHaveBeenCalledWith('actions', []);
  });

  it('shows an inline error for an invalid nameOverride and not for a valid one', () => {
    // Render with post_message already selected so the override inputs are visible.
    const { rerender } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ConnectorToolsetConfigPanel
          data={{
            vendor: 'slack',
            connectorInstanceId: 'ci-1',
            actions: [{ componentName: 'post_message', nameOverride: 'notify team' }],
          }}
          organizationId="org-1"
          onChange={vi.fn()}
          manifestsById={
            new Map([
              [
                'slack.post_message',
                {
                  componentId: 'slack.post_message',
                  vendor: 'slack',
                  name: 'post_message',
                  displayName: 'Post Message',
                  description: '',
                  icon: '',
                  category: 'CONNECTOR' as never,
                  kind: ComponentKindENUM.ACTION,
                  version: 1,
                  changelog: [],
                  inputs: [],
                  outputs: [],
                  toolEligible: true,
                  mutating: true,
                },
              ],
            ])
          }
        />
      </QueryClientProvider>,
    );

    // "notify team" has a space → invalid → error must be visible.
    expect(
      screen.getByText('Only letters, numbers, _ and - are allowed'),
    ).toBeInTheDocument();

    // Re-render with a valid override — error must be gone.
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ConnectorToolsetConfigPanel
          data={{
            vendor: 'slack',
            connectorInstanceId: 'ci-1',
            actions: [{ componentName: 'post_message', nameOverride: 'notify_team' }],
          }}
          organizationId="org-1"
          onChange={vi.fn()}
          manifestsById={
            new Map([
              [
                'slack.post_message',
                {
                  componentId: 'slack.post_message',
                  vendor: 'slack',
                  name: 'post_message',
                  displayName: 'Post Message',
                  description: '',
                  icon: '',
                  category: 'CONNECTOR' as never,
                  kind: ComponentKindENUM.ACTION,
                  version: 1,
                  changelog: [],
                  inputs: [],
                  outputs: [],
                  toolEligible: true,
                  mutating: true,
                },
              ],
            ])
          }
        />
      </QueryClientProvider>,
    );

    expect(
      screen.queryByText('Only letters, numbers, _ and - are allowed'),
    ).not.toBeInTheDocument();
  });

  it('still calls onChange with the invalid value so in-progress text is not lost', () => {
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ConnectorToolsetConfigPanel
          data={{
            vendor: 'slack',
            connectorInstanceId: 'ci-1',
            actions: [{ componentName: 'post_message' }],
          }}
          organizationId="org-1"
          onChange={onChange}
          manifestsById={
            new Map([
              [
                'slack.post_message',
                {
                  componentId: 'slack.post_message',
                  vendor: 'slack',
                  name: 'post_message',
                  displayName: 'Post Message',
                  description: '',
                  icon: '',
                  category: 'CONNECTOR' as never,
                  kind: ComponentKindENUM.ACTION,
                  version: 1,
                  changelog: [],
                  inputs: [],
                  outputs: [],
                  toolEligible: true,
                  mutating: true,
                },
              ],
            ])
          }
        />
      </QueryClientProvider>,
    );

    // The name override text input is the first text input rendered inside the action row.
    const nameInput = screen.getByPlaceholderText(/Tool name/i);
    fireEvent.change(nameInput, { target: { value: 'notify team' } });

    // Value is persisted even though it is invalid.
    expect(onChange).toHaveBeenCalledWith(
      'actions',
      expect.arrayContaining([
        expect.objectContaining({ componentName: 'post_message', nameOverride: 'notify team' }),
      ]),
    );
  });
});
