import { describe, it, expect } from 'vitest';
import { previewMapping } from './runtimePreview';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';

const cfg = (mappings: DataMapperConfigDTO['mappings']): DataMapperConfigDTO => ({
  mode: 'manual',
  source: { kind: 'sample', data: {}, inferred: { kind: 'object', optional: false, fields: {} } },
  target: { kind: 'manual', inferred: { kind: 'object', optional: false, fields: {} } },
  mappings,
  dynamicFields: [],
  outputMode: 'single',
  errorMode: 'fail',
  cacheMode: 'always',
});

describe('previewMapping', () => {
  it('direct-copies fields', () => {
    const out = previewMapping(
      { firstName: 'A', lastName: 'B' },
      cfg([
        { id: '1', scope: '$', sourcePath: '$.firstName', targetPath: '$.FirstName', transforms: [] },
        { id: '2', scope: '$', sourcePath: '$.lastName', targetPath: '$.LastName', transforms: [] },
      ]),
    );
    expect(out.output).toEqual({ FirstName: 'A', LastName: 'B' });
  });

  it('applies built-in transform chain', () => {
    const out = previewMapping(
      { firstName: '  ada  ' },
      cfg([
        {
          id: '1', scope: '$', sourcePath: '$.firstName', targetPath: '$.FirstName',
          transforms: [
            { kind: 'builtin', op: 'TRIM' as never },
            { kind: 'builtin', op: 'UPPERCASE' as never },
          ],
        },
      ]),
    );
    expect(out.output).toEqual({ FirstName: 'ADA' });
  });

  it('emits info diagnostic for JS-transform mappings', () => {
    const out = previewMapping({ name: 'hi' }, cfg([
      { id: 'm1', scope: '$', sourcePath: '$.name', targetPath: '$.Name',
        transforms: [{ kind: 'js', source: 'return value;' }] },
    ]));
    expect(out.diagnostics.some(d => d.mappingId === 'm1' && /JS/.test(d.message))).toBe(true);
  });

  it('records error diagnostic when a built-in throws', () => {
    const out = previewMapping(
      { name: 'abc' },
      cfg([
        {
          id: 'm-bad', scope: '$', sourcePath: '$.name', targetPath: '$.N',
          transforms: [{ kind: 'builtin', op: 'PARSE_NUMBER' as never }],
        },
      ]),
    );
    expect(out.diagnostics.some(d => d.mappingId === 'm-bad' && d.level === 'error')).toBe(true);
  });

  it('returns null for null/undefined record', () => {
    expect(previewMapping(null, cfg([])).output).toBe(null);
    expect(previewMapping(undefined, cfg([])).output).toBe(null);
  });

  it('wraps output when outputMode is wrapInArray', () => {
    const c = cfg([{ id: '1', scope: '$', sourcePath: '$.x', targetPath: '$.y', transforms: [] }]);
    c.outputMode = 'wrapInArray';
    const out = previewMapping({ x: 1 }, c);
    expect(out.output).toEqual([{ y: 1 }]);
  });

  it('handles deep paths', () => {
    const out = previewMapping(
      { user: { name: { first: 'Ada' } } },
      cfg([{ id: '1', scope: '$', sourcePath: '$.user.name.first', targetPath: '$.firstName', transforms: [] }]),
    );
    expect(out.output).toEqual({ firstName: 'Ada' });
  });

  it('writes to nested target paths', () => {
    const out = previewMapping(
      { name: 'Ada' },
      cfg([{ id: '1', scope: '$', sourcePath: '$.name', targetPath: '$.user.name', transforms: [] }]),
    );
    expect(out.output).toEqual({ user: { name: 'Ada' } });
  });

  it('returns undefined for missing source paths', () => {
    const out = previewMapping(
      { firstName: 'A' },
      cfg([{ id: '1', scope: '$', sourcePath: '$.missing', targetPath: '$.X', transforms: [] }]),
    );
    expect(out.output).toEqual({ X: undefined });
  });
});
