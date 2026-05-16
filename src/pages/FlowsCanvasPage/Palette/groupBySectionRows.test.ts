import { describe, it, expect } from 'vitest';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { groupBySectionRows } from './groupBySectionRows';

function mk(over: Partial<ComponentManifestDTO>): ComponentManifestDTO {
  return {
    componentId: over.componentId ?? 'x.y',
    vendor: over.vendor ?? 'x',
    name: over.name ?? 'y',
    displayName: over.displayName ?? 'X Y',
    description: '',
    icon: '',
    category: ComponentCategoryENUM.CONNECTOR,
    kind: ComponentKindENUM.ACTION,
    version: 1,
    changelog: [],
    inputs: [],
    outputs: [],
    ...over,
  };
}

describe('groupBySectionRows', () => {
  it('returns an empty array for an empty input', () => {
    expect(groupBySectionRows([])).toEqual([]);
  });

  it('emits a leaf for a single manifest with no vendorDisplayName', () => {
    const rows = groupBySectionRows([mk({ displayName: 'Alone' })]);
    expect(rows).toEqual([{ kind: 'leaf', manifest: expect.objectContaining({ displayName: 'Alone' }) }]);
  });

  it('emits a single leaf when only one component shares a vendor (no grouping)', () => {
    const rows = groupBySectionRows([
      mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', displayName: 'Slack Post' }),
    ]);
    expect(rows.length).toBe(1);
    expect(rows[0]).toEqual({ kind: 'leaf', manifest: expect.objectContaining({ displayName: 'Slack Post' }) });
  });

  it('groups when 2+ components share the same vendor', () => {
    const a = mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'slack.a', displayName: 'Slack Post' });
    const b = mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'slack.b', displayName: 'Slack Add Reaction' });
    const rows = groupBySectionRows([a, b]);
    expect(rows).toEqual([
      {
        kind: 'vendor',
        vendor: 'slack',
        vendorDisplayName: 'Slack',
        vendorIcon: 'MessageSquare',
        children: [
          expect.objectContaining({ displayName: 'Slack Add Reaction' }),
          expect.objectContaining({ displayName: 'Slack Post' }),
        ],
      },
    ]);
  });

  it('interleaves vendor groups and solo leaves alphabetically by visible label', () => {
    const slackA = mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'slack.a', displayName: 'Slack A' });
    const slackB = mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'slack.b', displayName: 'Slack B' });
    const discord = mk({ vendor: 'discord', vendorDisplayName: 'Discord', vendorIcon: 'MessageCircle', componentId: 'discord.send', displayName: 'Discord Send Message' });
    const apify = mk({ vendor: 'apify', vendorDisplayName: 'Apify', vendorIcon: 'Box', componentId: 'apify.run', displayName: 'Apify Run' });
    const rows = groupBySectionRows([slackA, discord, slackB, apify]);
    expect(rows.map((r) => (r.kind === 'vendor' ? r.vendorDisplayName : r.manifest.displayName)))
      .toEqual(['Apify Run', 'Discord Send Message', 'Slack']);
  });

  it('flatten: true emits every manifest as a leaf regardless of vendor', () => {
    const a = mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'slack.a', displayName: 'Slack A' });
    const b = mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'slack.b', displayName: 'Slack B' });
    const rows = groupBySectionRows([a, b], { flatten: true });
    expect(rows.map((r) => r.kind)).toEqual(['leaf', 'leaf']);
    expect(rows.map((r) => (r.kind === 'leaf' ? r.manifest.displayName : ''))).toEqual(['Slack A', 'Slack B']);
  });

  it('emits a group for 3+ same-vendor and a leaf for the lone different-vendor', () => {
    const slackA = mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'slack.a', displayName: 'Slack A' });
    const slackB = mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'slack.b', displayName: 'Slack B' });
    const slackC = mk({ vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'slack.c', displayName: 'Slack C' });
    const stripe = mk({ vendor: 'stripe', vendorDisplayName: 'Stripe', vendorIcon: 'CreditCard', componentId: 'stripe.x', displayName: 'Stripe Charge' });
    const rows = groupBySectionRows([slackA, stripe, slackC, slackB]);
    expect(rows).toEqual([
      { kind: 'vendor', vendor: 'slack', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', children: [
        expect.objectContaining({ displayName: 'Slack A' }),
        expect.objectContaining({ displayName: 'Slack B' }),
        expect.objectContaining({ displayName: 'Slack C' }),
      ]},
      { kind: 'leaf', manifest: expect.objectContaining({ displayName: 'Stripe Charge' }) },
    ]);
  });

  it('does not group when 2 components have vendorDisplayName but different vendor strings', () => {
    const a = mk({ vendor: 'slack-a', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'a.x', displayName: 'Slack A' });
    const b = mk({ vendor: 'slack-b', vendorDisplayName: 'Slack', vendorIcon: 'MessageSquare', componentId: 'b.x', displayName: 'Slack B' });
    const rows = groupBySectionRows([a, b]);
    expect(rows.map((r) => r.kind)).toEqual(['leaf', 'leaf']);
  });
});
