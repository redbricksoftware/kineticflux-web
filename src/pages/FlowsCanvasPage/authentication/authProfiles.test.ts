import { describe, expect, it } from 'vitest';
import {
  assignNodeToAuthProfile,
  getDefaultProfileName,
  normalizeAuthProfiles,
  removeSplitAuthProfile,
  renameAuthProfile,
  splitAuthProfile,
  type FlowConnectorAuthProfile,
  type AuthNodeTarget,
} from './authProfiles';

describe('authProfiles helpers', () => {
  const slackTargets: AuthNodeTarget[] = [
    { nodeId: 'n1', vendor: 'slack', inputName: 'botToken', secretRefId: '' },
  ];

  it('one connector on canvas derives one shared profile named "Slack Auth"', () => {
    const profiles = normalizeAuthProfiles([], slackTargets);
    expect(profiles).toHaveLength(1);
    expect(profiles[0]?.name).toBe('Slack Auth');
    expect(profiles[0]?.connectorVendor).toBe('slack');
  });

  it('split creates Slack Auth 2 then Slack Auth 3', () => {
    const base = normalizeAuthProfiles([], slackTargets);
    const second = splitAuthProfile(base, 'slack');
    const third = splitAuthProfile(second, 'slack');
    expect(second.map((p) => p.name)).toEqual(['Slack Auth', 'Slack Auth 2']);
    expect(third.map((p) => p.name)).toEqual(['Slack Auth', 'Slack Auth 2', 'Slack Auth 3']);
  });

  it('rename updates profile name', () => {
    const base = normalizeAuthProfiles([], slackTargets);
    const renamed = renameAuthProfile(base, base[0]!.profileId, 'Slack Prod Auth');
    expect(renamed[0]?.name).toBe('Slack Prod Auth');
  });

  it('remove split reassigns nodes to primary and returns to single "Slack Auth"', () => {
    const base = normalizeAuthProfiles([], [
      { nodeId: 'n1', vendor: 'slack', inputName: 'botToken', secretRefId: 'secret-a' },
      { nodeId: 'n2', vendor: 'slack', inputName: 'botToken', secretRefId: 'secret-b' },
    ]);
    const split = splitAuthProfile(base, 'slack');
    const primary = split[0]!;
    const secondary = split[1]!;
    const assigned = assignNodeToAuthProfile(split, 'slack', 'n2', secondary.profileId);
    const removed = removeSplitAuthProfile(assigned, secondary.profileId);
    expect(removed).toHaveLength(1);
    expect(removed[0]?.name).toBe('Slack Auth');
    expect(removed[0]?.profileId).toBe(primary.profileId);
    expect(removed[0]?.vertexIds).toEqual(expect.arrayContaining(['n1', 'n2']));
  });

  it('getDefaultProfileName uses vendor label and numeric suffix', () => {
    expect(getDefaultProfileName('gmail', 1)).toBe('Gmail Auth');
    expect(getDefaultProfileName('google_drive', 2)).toBe('Google Drive Auth 2');
  });

  it('normalization keeps existing names/order for existing vendor profiles', () => {
    const existing: FlowConnectorAuthProfile[] = [
      {
        profileId: 'p1',
        connectorVendor: 'slack',
        name: 'Slack Auth',
        secretRefId: 'secret-1',
        vertexIds: ['n1'],
      },
      {
        profileId: 'p2',
        connectorVendor: 'slack',
        name: 'Slack Auth 2',
        secretRefId: 'secret-2',
        vertexIds: ['n2'],
      },
    ];
    const normalized = normalizeAuthProfiles(existing, [
      { nodeId: 'n1', vendor: 'slack', inputName: 'botToken', secretRefId: 'secret-1' },
      { nodeId: 'n2', vendor: 'slack', inputName: 'botToken', secretRefId: 'secret-2' },
    ]);
    expect(normalized.map((p) => p.profileId)).toEqual(['p1', 'p2']);
    expect(normalized.map((p) => p.name)).toEqual(['Slack Auth', 'Slack Auth 2']);
  });
});
