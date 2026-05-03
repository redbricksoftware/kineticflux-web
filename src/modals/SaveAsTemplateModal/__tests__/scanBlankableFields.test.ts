import { describe, expect, it } from 'vitest';
import { scanBlankableFields } from '../scanBlankableFields';

function n(id: string, displayName: string, fields: Record<string, unknown>) {
  return {
    id,
    data: { node: { display_name: displayName, template: fields } },
  };
}

describe('scanBlankableFields', () => {
  it('flags password=true fields', () => {
    const out = scanBlankableFields({
      nodes: [n('1', 'C', { tok: { display_name: 'Token', password: true, value: 'x' } })],
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      nodeId: '1',
      fieldName: 'tok',
      fieldDisplayName: 'Token',
      componentDisplayName: 'C',
    });
  });

  it('flags SecretStrInput input type', () => {
    const out = scanBlankableFields({
      nodes: [n('1', 'C', { key: { _input_type: 'SecretStrInput', value: 'k' } })],
    });
    expect(out).toHaveLength(1);
    expect(out[0]!.fieldName).toBe('key');
  });

  it('flags TextFileSecretInput input type', () => {
    const out = scanBlankableFields({
      nodes: [n('1', 'C', { f: { _input_type: 'TextFileSecretInput', value: 'pem' } })],
    });
    expect(out).toHaveLength(1);
  });

  it('flags MultilineSecretInput input type', () => {
    const out = scanBlankableFields({
      nodes: [n('1', 'C', { m: { _input_type: 'MultilineSecretInput', value: 'multi' } })],
    });
    expect(out).toHaveLength(1);
  });

  it('flags __secretref_ value prefix', () => {
    const out = scanBlankableFields({
      nodes: [n('1', 'C', { ref: { value: '__secretref_abcdef' } })],
    });
    expect(out).toHaveLength(1);
    expect(out[0]!.fieldName).toBe('ref');
  });

  it('does NOT flag plain text fields', () => {
    const out = scanBlankableFields({
      nodes: [n('1', 'C', { msg: { value: 'hello' } })],
    });
    expect(out).toHaveLength(0);
  });

  it('does NOT flag non-string values', () => {
    const out = scanBlankableFields({
      nodes: [n('1', 'C', { count: { value: 42 }, flag: { value: true } })],
    });
    expect(out).toHaveLength(0);
  });

  it('does NOT flag autopromote (langflow-only concept removed)', () => {
    const out = scanBlankableFields({
      nodes: [n('1', 'C', { f: { auto_promote: true, value: 'x' } })],
    });
    expect(out).toHaveLength(0);
  });

  it('falls back fieldDisplayName to fieldName when display_name absent', () => {
    const out = scanBlankableFields({
      nodes: [n('1', 'C', { secret_thing: { password: true, value: 'x' } })],
    });
    expect(out[0]!.fieldDisplayName).toBe('secret_thing');
  });

  it('does not throw on missing template / data shape', () => {
    expect(() => scanBlankableFields({ nodes: [] })).not.toThrow();
    expect(() =>
      scanBlankableFields({
        nodes: [{ id: 'n1' }] as unknown as Parameters<typeof scanBlankableFields>[0]['nodes'],
      }),
    ).not.toThrow();
    expect(() =>
      scanBlankableFields({
        nodes: [{ id: 'n2', data: {} }] as unknown as Parameters<typeof scanBlankableFields>[0]['nodes'],
      }),
    ).not.toThrow();
  });

  it('walks multiple nodes and groups across them', () => {
    const out = scanBlankableFields({
      nodes: [
        n('a', 'AAA', { tok: { password: true, value: 'x' } }),
        n('b', 'BBB', { url: { _input_type: 'SecretStrInput', value: 'y' } }),
        n('c', 'CCC', { msg: { value: 'plain' } }),
      ],
    });
    expect(out).toHaveLength(2);
    expect(out.map((f) => f.nodeId).sort()).toEqual(['a', 'b']);
  });
});
