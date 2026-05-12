import { describe, it, expect } from 'vitest';
import type { Edge } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { buildInputRows } from './inputDisplay';

const baseManifest = {
  componentId: 'http.request',
  vendor: 'http',
  name: 'request',
  displayName: 'HTTP Request',
  description: '',
  icon: 'globe',
  category: 'OTHER',
  kind: 'ACTION',
  version: 1,
  outputs: [],
} as unknown as Omit<ComponentManifestDTO, 'inputs'>;

describe('buildInputRows', () => {
  it('renders SECRET inputs as a secret-ref row carrying the refId', () => {
    const manifest = {
      ...baseManifest,
      inputs: [{ type: InputTypeENUM.SECRET, name: 'cert_pem', displayName: 'Certificate', required: true }],
    } as ComponentManifestDTO;
    const data = { cert_pem: 'adp-prod-cert' };
    const rows = buildInputRows(manifest, data, [], 'this-vertex');
    expect(rows).toEqual([
      { kind: 'secret-ref', name: 'cert_pem', label: 'Certificate', refId: 'adp-prod-cert' },
    ]);
  });

  it('renders SECRET_FILE inputs as a secret-ref row', () => {
    const manifest = {
      ...baseManifest,
      inputs: [{ type: InputTypeENUM.SECRET_FILE, name: 'key_file', displayName: 'Key', required: true }],
    } as ComponentManifestDTO;
    const rows = buildInputRows(manifest, { key_file: 'pkcs12-ref' }, [], 'this-vertex');
    expect(rows[0]).toMatchObject({ kind: 'secret-ref', refId: 'pkcs12-ref' });
  });

  it('renders HANDLE inputs fed by an incoming edge as upstream rows', () => {
    const manifest = {
      ...baseManifest,
      inputs: [{ type: InputTypeENUM.HANDLE, name: 'body', displayName: 'Body', accepts: 'json' }],
    } as ComponentManifestDTO;
    const edges: Edge[] = [
      {
        id: 'e1',
        source: 'json-extract-3',
        sourceHandle: 'json',
        target: 'this-vertex',
        targetHandle: 'body',
      },
    ];
    const rows = buildInputRows(manifest, {}, edges, 'this-vertex');
    expect(rows).toEqual([
      { kind: 'upstream', name: 'body', label: 'Body', sourceVertexId: 'json-extract-3', sourcePort: 'json' },
    ]);
  });

  it('renders STRING inputs as value rows', () => {
    const manifest = {
      ...baseManifest,
      inputs: [{ type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' }],
    } as ComponentManifestDTO;
    const rows = buildInputRows(manifest, { url: 'https://api.example.com/v2/sync' }, [], 'this-vertex');
    expect(rows).toEqual([
      { kind: 'value', name: 'url', label: 'URL', display: 'https://api.example.com/v2/sync' },
    ]);
  });

  it('truncates long string values at 200 chars and marks truncated', () => {
    const long = 'x'.repeat(500);
    const manifest = {
      ...baseManifest,
      inputs: [{ type: InputTypeENUM.STRING, name: 'note', displayName: 'Note' }],
    } as ComponentManifestDTO;
    const rows = buildInputRows(manifest, { note: long }, [], 'this-vertex');
    expect(rows[0]).toMatchObject({ kind: 'value', display: 'x'.repeat(200) + '…', truncated: true });
  });

  it('falls back to the input name when displayName is missing', () => {
    const manifest = {
      ...baseManifest,
      inputs: [{ type: InputTypeENUM.STRING, name: 'raw_field' }],
    } as unknown as ComponentManifestDTO;
    const rows = buildInputRows(manifest, { raw_field: 'v' }, [], 'this-vertex');
    expect(rows[0]?.label).toBe('raw_field');
  });

  it('drops manifest inputs with no value and no incoming edge', () => {
    const manifest = {
      ...baseManifest,
      inputs: [
        { type: InputTypeENUM.STRING, name: 'present', displayName: 'P' },
        { type: InputTypeENUM.STRING, name: 'absent', displayName: 'A' },
      ],
    } as ComponentManifestDTO;
    const rows = buildInputRows(manifest, { present: 'x' }, [], 'this-vertex');
    expect(rows.map((r) => r.name)).toEqual(['present']);
  });

  it('preserves manifest input ordering', () => {
    const manifest = {
      ...baseManifest,
      inputs: [
        { type: InputTypeENUM.STRING, name: 'a', displayName: 'A' },
        { type: InputTypeENUM.STRING, name: 'b', displayName: 'B' },
        { type: InputTypeENUM.STRING, name: 'c', displayName: 'C' },
      ],
    } as ComponentManifestDTO;
    const rows = buildInputRows(manifest, { c: '3', a: '1', b: '2' }, [], 'this-vertex');
    expect(rows.map((r) => r.name)).toEqual(['a', 'b', 'c']);
  });

  it('renders non-HANDLE inputs fed by an incoming edge as upstream rows (per-input handle override)', () => {
    const manifest = {
      ...baseManifest,
      inputs: [
        { type: InputTypeENUM.MULTILINE_STRING, name: 'input', displayName: 'Input' },
      ],
    } as ComponentManifestDTO;
    const edges: Edge[] = [
      {
        id: 'e1',
        source: 'webhook-1',
        sourceHandle: 'body',
        target: 'this-vertex',
        targetHandle: 'input',
      },
    ];
    const rows = buildInputRows(manifest, {}, edges, 'this-vertex');
    expect(rows).toEqual([
      { kind: 'upstream', name: 'input', label: 'Input', sourceVertexId: 'webhook-1', sourcePort: 'body' },
    ]);
  });

  it('prefers the upstream edge over an authored literal on the same non-HANDLE input', () => {
    const manifest = {
      ...baseManifest,
      inputs: [{ type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' }],
    } as ComponentManifestDTO;
    const edges: Edge[] = [
      {
        id: 'e1',
        source: 'producer-1',
        sourceHandle: 'value',
        target: 'this-vertex',
        targetHandle: 'url',
      },
    ];
    const rows = buildInputRows(manifest, { url: 'stale-literal' }, edges, 'this-vertex');
    expect(rows[0]).toMatchObject({ kind: 'upstream', sourceVertexId: 'producer-1', sourcePort: 'value' });
  });

  it('renders INTEGER and BOOLEAN inputs by JSON-stringify', () => {
    const manifest = {
      ...baseManifest,
      inputs: [
        { type: InputTypeENUM.INTEGER, name: 'timeoutMs', displayName: 'Timeout (ms)' },
        { type: InputTypeENUM.BOOLEAN, name: 'verify', displayName: 'Verify' },
      ],
    } as ComponentManifestDTO;
    const rows = buildInputRows(manifest, { timeoutMs: 30000, verify: true }, [], 'this-vertex');
    expect(rows).toEqual([
      { kind: 'value', name: 'timeoutMs', label: 'Timeout (ms)', display: '30000' },
      { kind: 'value', name: 'verify', label: 'Verify', display: 'true' },
    ]);
  });
});
