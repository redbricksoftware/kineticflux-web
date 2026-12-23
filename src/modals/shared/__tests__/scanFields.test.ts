import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import { VERTEX_SAMPLE_OUTPUTS_KEY, VertexSampleSourceENUM } from '@kineticflux/shared-dto/components/component-sample.dto';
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

  it.each(['[REDACTED]', 'https://x.example/?key=[REDACTED]', { headers: [{ value: '[REDACTED]' }] }])('always blanks what svc hid from the person who saves: %j', (text) => {
    expect(scanFields({ nodes: [node('n1', { text })] }, MANIFESTS)).toMatchObject([{ fieldName: 'text', kind: 'SECRET_LOCKED', currentValue: '••••••••' }]);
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

  it('takes a connection for a connection, however its input is called', () => {
    const speech = { ...manifest, inputs: [{ type: InputTypeENUM.CONNECTOR_INSTANCE, name: 'openaiCredential', displayName: 'x', vendor: 'openai' }] } as unknown as ComponentManifestDTO;
    const [row] = scanFields({ nodes: [node('n', { openaiCredential: SECRET_REF_UUID })] }, new Map([[COMPONENT_ID, speech]]));
    expect(row!.kind).toBe('SECRET_LOCKED');
  });

  // svc blanks these too: two triggers keep a credential in a plain input (runner-202-01).
  it.each([
    ['verifyToken', 'my own words', 'SECRET_SUSPECTED'],
    ['apiKey', 12345678, 'SECRET_SUSPECTED'],
    ['clientSecret', 'Bearer {{$json.token}} x', 'SECRET_SUSPECTED'],
    ['apiKey', '{{$json.key}}', 'OPTIONAL'],
    ['apiKey', 'KF_VAR_my_key_1a2b', 'OPTIONAL'],
    ['pageToken', 'abc', 'OPTIONAL'],
    ['projectKey', 'KF', 'OPTIONAL'],
    ['monkey', 'abc', 'OPTIONAL'],
  ])('a plain input %s with the value %s is %s', (name, value, kind) => {
    const trigger = { ...manifest, componentId: 'x.trigger', inputs: [{ type: InputTypeENUM.STRING, name, displayName: name }] } as unknown as ComponentManifestDTO;
    const [row] = scanFields({ nodes: [{ id: 'n', data: { componentId: 'x.trigger', [name]: value } }] }, new Map([['x.trigger', trigger]]));
    expect(row!.kind).toBe(kind);
    expect(row!.currentValue === '••••••••').toBe(kind === 'SECRET_SUSPECTED');
  });

  it('truncates long non-secret values to 80 chars + ellipsis', () => {
    const long = 'x'.repeat(200);
    const rows = scanFields({ nodes: [node('n1', { channel: long })] }, MANIFESTS);
    expect(rows[0]!.currentValue).toBe('x'.repeat(80) + '…');
  });

  it('PARITY: the flagged set (SECRET_LOCKED ∪ SECRET_SUSPECTED) equals what svc blanks', () => {
    // svc deletes: manifest SECRET/SECRET_FILE/CONNECTOR_INSTANCE + secret-shaped
    // values, now including ones nested inside object/array fields. Assert the
    // web flags exactly that set for a mixed node.
    const rows = scanFields(
      {
        nodes: [
          node('n1', {
            apiKey: SECRET_REF_UUID,
            connectorInstanceId: SECRET_REF_UUID,
            text: ANTHROPIC_KEY,
            headers: { Authorization: `Bearer ${ANTHROPIC_KEY}` },
            channel: '#ops',
          }),
        ],
      },
      MANIFESTS,
    );
    const flagged = rows.filter((r) => r.kind === 'SECRET_LOCKED' || r.kind === 'SECRET_SUSPECTED').map((r) => r.fieldName).sort();
    expect(flagged).toEqual(['apiKey', 'connectorInstanceId', 'headers', 'text']);
    // channel is the only survivor.
    expect(rows.find((r) => r.fieldName === 'channel')!.kind).toBe('OPTIONAL');
  });
});

// ── WEB-SEC-171: object/array-valued fields were skipped entirely ────────────
describe('scanFields — object/array-valued fields', () => {
  it('flags a DATA-typed headers object holding a bearer token and does NOT echo it', () => {
    // The reported leak: `classify` only ran the value heuristic on strings, so
    // this row was OPTIONAL and `redactForDisplay` printed the first 80 chars of
    // the JSON — the bearer token — verbatim in the review list.
    const rows = scanFields({ nodes: [node('n1', { headers: { Authorization: `Bearer ${ANTHROPIC_KEY}` } })] }, MANIFESTS);
    const row = rows.find((r) => r.fieldName === 'headers')!;
    expect(row.kind).toBe('SECRET_SUSPECTED');
    expect(row.currentValue).toBe('••••••••');
    expect(row.currentValue).not.toContain('sk-ant');
  });

  it('flags a credential nested deeper in a config object or inside an array', () => {
    const rows = scanFields(
      { nodes: [node('n1', { cfg: { auth: { nested: [{ apiKey: SLACK_TOKEN }] } }, rows: [{ token: ANTHROPIC_KEY }] })] },
      MANIFESTS,
    );
    expect(rows.find((r) => r.fieldName === 'cfg')!.kind).toBe('SECRET_SUSPECTED');
    expect(rows.find((r) => r.fieldName === 'rows')!.kind).toBe('SECRET_SUSPECTED');
  });

  it('keeps an ordinary {key,value} table and data-mapper config OPTIONAL', () => {
    const rows = scanFields(
      {
        nodes: [
          node('n1', {
            headers: [{ key: 'Content-Type', value: 'application/json' }],
            mapper: { mappings: [{ sourcePath: 'worker.legalName', targetPath: 'employee.name' }] },
          }),
        ],
      },
      MANIFESTS,
    );
    expect(rows.find((r) => r.fieldName === 'headers')!.kind).toBe('OPTIONAL');
    expect(rows.find((r) => r.fieldName === 'mapper')!.kind).toBe('OPTIONAL');
  });
});

// ── WEB-SEC-171 / SVC-SEC-171: captured-run sample data ─────────────────────
describe('scanFields — captured-run sample data', () => {
  const authored = { label: 'Example', data: { name: 'Jane Example' }, source: VertexSampleSourceENUM.USER_PASTED };
  const captured = {
    label: 'From last run',
    data: { ssn: '123-45-6789' },
    source: VertexSampleSourceENUM.CAPTURED_RUN,
    capturedFromRunId: SECRET_REF_UUID,
    capturedAt: '2026-07-20T10:00:00.000Z',
  };

  it('surfaces a CAPTURED_SAMPLE row with the strip/keep counts, never echoing the payload', () => {
    const rows = scanFields({ nodes: [node('n1', { [VERTEX_SAMPLE_OUTPUTS_KEY]: [authored, captured] })] }, MANIFESTS);
    const row = rows.find((r) => r.fieldName === VERTEX_SAMPLE_OUTPUTS_KEY)!;
    expect(row.kind).toBe('CAPTURED_SAMPLE');
    expect(row.sampleCounts).toEqual({ retained: 1, removed: 1 });
    expect(row.currentValue).toBe('');
    expect(JSON.stringify(row)).not.toContain('123-45-6789');
  });

  it('leaves an all-hand-authored sample list OPTIONAL (nothing is being stripped)', () => {
    const rows = scanFields({ nodes: [node('n1', { [VERTEX_SAMPLE_OUTPUTS_KEY]: [authored] })] }, MANIFESTS);
    const row = rows.find((r) => r.fieldName === VERTEX_SAMPLE_OUTPUTS_KEY)!;
    expect(row.kind).toBe('OPTIONAL');
    expect(row.sampleCounts).toBeUndefined();
  });

  it('flags the field as a suspected secret when a hand-authored sample has a credential in it', () => {
    const poisoned = { label: 'Example', data: { headers: { Authorization: `Bearer ${ANTHROPIC_KEY}` } }, source: VertexSampleSourceENUM.USER_PASTED };
    const rows = scanFields({ nodes: [node('n1', { [VERTEX_SAMPLE_OUTPUTS_KEY]: [poisoned] })] }, MANIFESTS);
    expect(rows.find((r) => r.fieldName === VERTEX_SAMPLE_OUTPUTS_KEY)!.kind).toBe('SECRET_SUSPECTED');
  });

  it('PARITY: what the UI marks as stripped is what svc actually strips', () => {
    // svc deletes captured entries at publish (applyBlanking) and again at
    // serve/clone; the UI must not present that field as an untouched OPTIONAL.
    const rows = scanFields({ nodes: [node('n1', { [VERTEX_SAMPLE_OUTPUTS_KEY]: [captured] })] }, MANIFESTS);
    expect(rows.find((r) => r.fieldName === VERTEX_SAMPLE_OUTPUTS_KEY)!.kind).not.toBe('OPTIONAL');
  });
});
