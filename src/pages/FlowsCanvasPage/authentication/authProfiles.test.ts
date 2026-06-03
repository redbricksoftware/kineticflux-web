import { describe, expect, it } from 'vitest';
import {
  deriveAuthNodeTargets,
  assignNodeToAuthProfile,
  getConnectorAuthInputs,
  getDefaultProfileName,
  getAssignedProfile,
  normalizeAuthProfiles,
  removeSplitAuthProfile,
  renameAuthProfile,
  splitAuthProfile,
  type FlowConnectorAuthProfile,
  type AuthNodeTarget,
} from './authProfiles';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { Node } from '@xyflow/react';

describe('authProfiles helpers', () => {
  const slackTargets: AuthNodeTarget[] = [
    { nodeId: 'n1', vendor: 'slack', fields: { botToken: '' } },
  ];

  it('one connector on canvas derives one shared profile with vendor label as name', () => {
    const profiles = normalizeAuthProfiles([], slackTargets);
    expect(profiles).toHaveLength(1);
    // Language-neutral: no "Auth" suffix baked in (finding #7).
    expect(profiles[0]?.name).toBe('Slack');
    expect(profiles[0]?.connectorVendor).toBe('slack');
  });

  it('split creates "Slack 2" then "Slack 3" (language-neutral numeric suffix)', () => {
    const base = normalizeAuthProfiles([], slackTargets);
    const second = splitAuthProfile(base, 'slack');
    const third = splitAuthProfile(second, 'slack');
    expect(second.map((p) => p.name)).toEqual(['Slack', 'Slack 2']);
    expect(third.map((p) => p.name)).toEqual(['Slack', 'Slack 2', 'Slack 3']);
  });

  it('rename updates profile name', () => {
    const base = normalizeAuthProfiles([], slackTargets);
    const renamed = renameAuthProfile(base, base[0]!.profileId, 'Slack Prod Auth');
    expect(renamed[0]?.name).toBe('Slack Prod Auth');
  });

  it('remove split reassigns nodes to primary and returns to single profile', () => {
    const base = normalizeAuthProfiles([], [
      { nodeId: 'n1', vendor: 'slack', fields: { botToken: 'secret-a' } },
      { nodeId: 'n2', vendor: 'slack', fields: { botToken: 'secret-b' } },
    ]);
    const split = splitAuthProfile(base, 'slack');
    const primary = split[0]!;
    const secondary = split[1]!;
    const assigned = assignNodeToAuthProfile(split, 'slack', 'n2', secondary.profileId);
    const removed = removeSplitAuthProfile(assigned, secondary.profileId);
    expect(removed).toHaveLength(1);
    // When only one profile remains, it gets the default single-profile name (vendor label, no "Auth").
    expect(removed[0]?.name).toBe('Slack');
    expect(removed[0]?.profileId).toBe(primary.profileId);
    expect(removed[0]?.vertexIds).toEqual(expect.arrayContaining(['n1', 'n2']));
  });

  it('getDefaultProfileName uses vendor label and numeric suffix (language-neutral, no "Auth")', () => {
    // Finding #7: no English "Auth" word baked into the stored profile name.
    expect(getDefaultProfileName('gmail', 1)).toBe('Gmail');
    expect(getDefaultProfileName('google_drive', 2)).toBe('Google Drive 2');
  });

  it('normalization keeps existing names/order for existing vendor profiles', () => {
    const existing: FlowConnectorAuthProfile[] = [
      {
        profileId: 'p1',
        connectorVendor: 'slack',
        name: 'Slack Auth',
        fields: { botToken: 'secret-1' },
        vertexIds: ['n1'],
      },
      {
        profileId: 'p2',
        connectorVendor: 'slack',
        name: 'Slack Auth 2',
        fields: { botToken: 'secret-2' },
        vertexIds: ['n2'],
      },
    ];
    const normalized = normalizeAuthProfiles(existing, [
      { nodeId: 'n1', vendor: 'slack', fields: { botToken: 'secret-1' } },
      { nodeId: 'n2', vendor: 'slack', fields: { botToken: 'secret-2' } },
    ]);
    expect(normalized.map((p) => p.profileId)).toEqual(['p1', 'p2']);
    expect(normalized.map((p) => p.name)).toEqual(['Slack Auth', 'Slack Auth 2']);
  });

  it('deriveAuthNodeTargets collects multi-field connector auth metadata fields', () => {
    const manifest: ComponentManifestDTO = {
      componentId: 'adp.api_request',
      vendor: 'adp',
      name: 'adp_api_request',
      displayName: 'ADP API Request',
      description: '',
      icon: '',
      category: ComponentCategoryENUM.CONNECTOR,
      kind: ComponentKindENUM.ACTION,
      version: 1,

      changelog: [],
      inputs: [
        {
          type: InputTypeENUM.SECRET,
          name: 'client_id',
          displayName: 'Client ID',
          auth: { scope: 'connector', fieldKey: 'client_id' },
        } as InputDefinitionDTO,
        {
          type: InputTypeENUM.SECRET,
          name: 'client_secret',
          displayName: 'Client Secret',
          auth: { scope: 'connector', fieldKey: 'client_secret' },
        } as InputDefinitionDTO,
        {
          type: InputTypeENUM.SECRET_FILE,
          name: 'private_key_pem',
          displayName: 'Private Key',
          fileTypes: ['pem'],
          auth: { scope: 'connector', fieldKey: 'private_key_pem' },
        } as InputDefinitionDTO,
      ],
      outputs: [],
    };
    const nodes: Node[] = [
      {
        id: 'n-adp',
        type: 'component',
        position: { x: 0, y: 0 },
        data: {
          componentId: 'adp.api_request',
          client_id: 'sec-client',
          client_secret: 'sec-secret',
          private_key_pem: 'sec-key',
        },
      },
    ];
    const targets = deriveAuthNodeTargets(nodes, new Map([[manifest.componentId, manifest]]));
    expect(targets).toHaveLength(1);
    expect(targets[0]).toMatchObject({
      nodeId: 'n-adp',
      vendor: 'adp',
      fields: {
        client_id: 'sec-client',
        client_secret: 'sec-secret',
        private_key_pem: 'sec-key',
      },
    });
  });

  it('normalizeAuthProfiles seeds default profile fields from derived targets', () => {
    const profiles = normalizeAuthProfiles([], [
      {
        nodeId: 'n-adp',
        vendor: 'adp',
        fields: {
          client_id: 'sec-client',
          client_secret: 'sec-secret',
        },
      },
    ]);
    expect(profiles).toHaveLength(1);
    expect(profiles[0]?.fields).toEqual({
      client_id: 'sec-client',
      client_secret: 'sec-secret',
    });
  });

  it('getConnectorAuthInputs includes auth metadata and legacy Authentication input', () => {
    const manifest: ComponentManifestDTO = {
      componentId: 'slack.post_message',
      vendor: 'slack',
      name: 'post_message',
      displayName: 'Slack Post Message',
      description: '',
      icon: '',
      category: ComponentCategoryENUM.CONNECTOR,
      kind: ComponentKindENUM.ACTION,
      version: 1,

      changelog: [],
      inputs: [
        {
          type: InputTypeENUM.SECRET,
          name: 'botToken',
          displayName: 'Authentication',
          required: true,
        },
        {
          type: InputTypeENUM.SECRET,
          name: 'workspaceToken',
          displayName: 'Workspace Token',
          required: true,
          auth: { scope: 'connector', fieldKey: 'workspaceToken' },
        } as InputDefinitionDTO,
      ],
      outputs: [],
    };

    const authInputs = getConnectorAuthInputs(manifest);
    expect(authInputs).toEqual([
      { inputName: 'workspaceToken', fieldKey: 'workspaceToken', label: 'Workspace Token' },
      { inputName: 'botToken', fieldKey: 'botToken', label: 'Authentication' },
    ]);
  });

  it('getAssignedProfile falls back to field value match when vertexIds not yet seeded', () => {
    const profiles: FlowConnectorAuthProfile[] = [
      {
        profileId: 'p1',
        connectorVendor: 'adp',
        name: 'Adp Auth',
        fields: { client_id: 'sec-a' },
        vertexIds: [],
      },
      {
        profileId: 'p2',
        connectorVendor: 'adp',
        name: 'Adp Auth 2',
        fields: { client_id: 'sec-b' },
        vertexIds: [],
      },
    ];
    const assigned = getAssignedProfile(profiles, 'adp', 'n1', { client_id: 'sec-b' });
    expect(assigned?.profileId).toBe('p2');
  });
});
