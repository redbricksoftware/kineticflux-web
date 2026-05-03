import { describe, it, expect } from 'vitest';
import { previewMapping } from './runtimePreview';
import type { DataMapperConfigDTO } from '@integrationbuilder/shared-dto';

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

describe('previewMapping (1b subset)', () => {
  it('direct-copies fields', () => {
    const out = previewMapping(
      { firstName: 'A', lastName: 'B' },
      cfg([
        { id: '1', scope: '$', sourcePath: '$.firstName', targetPath: '$.FirstName', transforms: [] },
        { id: '2', scope: '$', sourcePath: '$.lastName', targetPath: '$.LastName', transforms: [] },
      ]),
    );
    expect(out).toEqual({ FirstName: 'A', LastName: 'B' });
  });

  it('skips mappings with transforms (1c territory)', () => {
    const out = previewMapping(
      { firstName: 'A' },
      cfg([
        {
          id: '1', scope: '$', sourcePath: '$.firstName', targetPath: '$.FirstName',
          transforms: [{ kind: 'builtin', op: 'TRIM' as never }],
        },
      ]),
    );
    expect(out).toEqual({});
  });

  it('returns null for null/undefined record', () => {
    expect(previewMapping(null, cfg([]))).toBe(null);
    expect(previewMapping(undefined, cfg([]))).toBe(null);
  });

  it('wraps output when outputMode is wrapInArray', () => {
    const c = cfg([{ id: '1', scope: '$', sourcePath: '$.x', targetPath: '$.y', transforms: [] }]);
    c.outputMode = 'wrapInArray';
    const out = previewMapping({ x: 1 }, c);
    expect(out).toEqual([{ y: 1 }]);
  });

  it('handles deep paths', () => {
    const out = previewMapping(
      { user: { name: { first: 'Ada' } } },
      cfg([{ id: '1', scope: '$', sourcePath: '$.user.name.first', targetPath: '$.firstName', transforms: [] }]),
    );
    expect(out).toEqual({ firstName: 'Ada' });
  });

  it('writes to nested target paths', () => {
    const out = previewMapping(
      { name: 'Ada' },
      cfg([{ id: '1', scope: '$', sourcePath: '$.name', targetPath: '$.user.name', transforms: [] }]),
    );
    expect(out).toEqual({ user: { name: 'Ada' } });
  });

  it('returns undefined for missing source paths', () => {
    const out = previewMapping(
      { firstName: 'A' },
      cfg([{ id: '1', scope: '$', sourcePath: '$.missing', targetPath: '$.X', transforms: [] }]),
    );
    expect(out).toEqual({ X: undefined });
  });
});
