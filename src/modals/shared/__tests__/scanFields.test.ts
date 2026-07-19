import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { scanFields } from '../scanFields';

// ── Manifest fixture — the load-bearing gate for secret classification ───────
const COMPONENT_ID = 'slack.post_message';

const manifest: ComponentManifestDTO = {
  componentId: COMPONENT_ID,
  vendor: 'slack',
  name: 'post_message',
  displayName: 'Post Message',
  description: '',
  icon: '',
  category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  changelog: [],
  inputs: [
    { type: InputTypeENUM.SECRET, name: 'apiKey', displayName: 'API Key' },
    { type: InputTypeENUM.CONNECTOR_INSTANCE, name: 'connectorInstanceId', displayName: 'Connection', vendor: 'slack' },
    { type: InputTypeENUM.STRING, name: 'channel', displayName: 'Channel' },
    { type: InputTypeENUM.STRING, name: 'text', displayName: 'Message' },
  ],
  outputs: [],
} as unknown as ComponentManifestDTO;

const MANIFESTS = new Map<string, ComponentManifestDTO>([[COMPONENT_ID, manifest]]);

const SECRET_REF_UUID = '018f4e2a-1b2c-7d3e-8f90-1a2b3c4d5e6f'; // canonical UUID — value heuristic EXEMPTS it
const ANTHROPIC_KEY = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
const SLACK_TOKEN = 'xoxb-1234567890abcdefghij';

/** Build a flat component node: `data` carries componentId + field values. */
function node(id: string, data: Record<string, unknown>) {
  return { id, data: { componentId: COMPONENT_ID, ...data } };
}

describe('scanFields', () => {
  it('classifies flat fields off the manifest input type; the review list is NON-empty for a real graph (WEB-SEC-170)', () => {
    const rows = scanFields(
      { nodes: [node('n1', { apiKey: SECRET_REF_UUID, connectorInstanceId: SECRET_REF_UUID, channel: '#newhire', empty: '' })] },
      MANIFESTS,
    );
    const byField = (f: string) => rows.find((r) => r.fieldName === f);

    // Proves SEC-170 closed: the scanner now returns rows for a real flat graph.
    expect(rows.length).toBeGreaterThan(0);

    // Bound SECRET field stores a bare secretRefId UUID (value heuristic exempts
    // it) — only the manifest TYPE catches it.
    expect(byField('apiKey')!.kind).toBe('SECRET_LOCKED');
    expect(byField('apiKey')!.currentValue).toBe('••••••••');
    // Connector-instance binding — locked (org-specific, useless cross-org).
    expect(byField('connectorInstanceId')!.kind).toBe('SECRET_LOCKED');
    expect(byField('connectorInstanceId')!.currentValue).toBe('••••••••');
    // Ordinary config — kept, value shown.
    expect(byField('channel')!.kind).toBe('OPTIONAL');
    expect(byField('channel')!.currentValue).toBe('#newhire');
    // Empty value → no row.
    expect(byField('empty')).toBeUndefined();

    // Display names come from the manifest.
    expect(byField('apiKey')!.componentDisplayName).toBe('Post Message');
    expect(byField('apiKey')!.fieldDisplayName).toBe('API Key');
  });

  it('flags a secret-shaped value in a plain STRING field as SECRET_SUSPECTED and masks it (WEB-SEC-005)', () => {
    const rows = scanFields(
      { nodes: [node('n1', { text: ANTHROPIC_KEY, channel: 'runs every morning' })] },
      MANIFESTS,
    );
    const byField = (f: string) => rows.find((r) => r.fieldName === f)!;
    expect(byField('text').kind).toBe('SECRET_SUSPECTED');
    expect(byField('text').currentValue).toBe('••••••••'); // masked, not echoed
    expect(byField('channel').kind).toBe('OPTIONAL');
  });

  it('exempts a canonical UUID stored in a plain field (org identifier, not a credential)', () => {
    // A UUID in a NON-secret-typed field must stay OPTIONAL (not suspected).
    const rows = scanFields({ nodes: [node('n1', { channel: SECRET_REF_UUID })] }, MANIFESTS);
    expect(rows.find((r) => r.fieldName === 'channel')!.kind).toBe('OPTIONAL');
  });

  it('never emits rows for reserved framework keys', () => {
    const rows = scanFields(
      { nodes: [{ id: 'n1', data: { componentId: COMPONENT_ID, componentVersion: 2, errorPolicy: { onError: 'continue' }, channel: '#ops' } }] },
      MANIFESTS,
    );
    expect(rows.map((r) => r.fieldName)).toEqual(['channel']);
  });

  it('fail-safe for an unknown componentId: secret-shaped strings still flagged, ordinary strings kept', () => {
    const rows = scanFields(
      { nodes: [{ id: 'n1', data: { componentId: 'unknown.component', token: SLACK_TOKEN, label: 'just a label' } }] },
      MANIFESTS,
    );
    const byField = (f: string) => rows.find((r) => r.fieldName === f)!;
    expect(byField('token').kind).toBe('SECRET_SUSPECTED');
    expect(byField('label').kind).toBe('OPTIONAL');
  });

  it('truncates long non-secret values to 80 chars + ellipsis', () => {
    const long = 'x'.repeat(200);
    const rows = scanFields({ nodes: [node('n1', { channel: long })] }, MANIFESTS);
    expect(rows[0]!.currentValue).toBe('x'.repeat(80) + '…');
  });

  it('PARITY: the flagged set (SECRET_LOCKED ∪ SECRET_SUSPECTED) equals what svc blanks', () => {
    // svc deletes: manifest SECRET/SECRET_FILE/CONNECTOR_INSTANCE + secret-shaped
    // plain strings. Assert the web flags exactly that set for a mixed node.
    const rows = scanFields(
      { nodes: [node('n1', { apiKey: SECRET_REF_UUID, connectorInstanceId: SECRET_REF_UUID, text: ANTHROPIC_KEY, channel: '#ops' })] },
      MANIFESTS,
    );
    const flagged = rows.filter((r) => r.kind === 'SECRET_LOCKED' || r.kind === 'SECRET_SUSPECTED').map((r) => r.fieldName).sort();
    expect(flagged).toEqual(['apiKey', 'connectorInstanceId', 'text']);
    // channel is the only survivor.
    expect(rows.find((r) => r.fieldName === 'channel')!.kind).toBe('OPTIONAL');
  });
});
