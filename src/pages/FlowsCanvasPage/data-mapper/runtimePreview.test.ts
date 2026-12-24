import { describe, it, expect } from 'vitest';
import { previewMapping as preview } from './runtimePreview';
import { RegexPending, type RegexReplace } from './transforms/regexInWorker';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import { BuiltinOpENUM } from '@kineticflux/shared-dto/components/data-mapper/builtin-op.enum';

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

const atOnce: RegexReplace = ({ pattern, flags, replacement, input }) => input.replace(new RegExp(pattern, flags), replacement);
const previewMapping = (record: unknown, config: DataMapperConfigDTO, regexReplace = atOnce) => preview(record, config, regexReplace);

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

  it('reads and writes fields of any name (shared-dto-003-03)', () => {
    const out = previewMapping(
      { 'first-name': 'A', list: [{ "it's": 1 }] },
      cfg([
        { id: '1', scope: '$', sourcePath: "$['first-name']", targetPath: "$.to['First Name']", transforms: [] },
        { id: '2', scope: '$', sourcePath: "$.list[0]['it\\'s']", targetPath: '$.n', transforms: [] },
        { id: '3', scope: '$', sourcePath: "$['__proto__']", targetPath: '$.p', transforms: [] },
      ]),
    );
    expect(out.output).toEqual({ to: { 'First Name': 'A' }, n: 1 });
    expect(out.diagnostics).toEqual([expect.objectContaining({ mappingId: '3', level: 'error' })]);
  });

  it('applies built-in transform chain', () => {
    const out = previewMapping(
      { firstName: '  ada  ' },
      cfg([
        {
          id: '1', scope: '$', sourcePath: '$.firstName', targetPath: '$.FirstName',
          transforms: [
            { kind: 'builtin', op: BuiltinOpENUM.TRIM },
            { kind: 'builtin', op: BuiltinOpENUM.UPPERCASE },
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
          transforms: [{ kind: 'builtin', op: BuiltinOpENUM.PARSE_NUMBER }],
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

  it('does not write a stray "undefined" key for a root ($) target path', () => {
    const out = previewMapping(
      { name: 'A' },
      cfg([{ id: '1', scope: '$', sourcePath: '$.name', targetPath: '$', transforms: [] }]),
    );
    expect(out.output).toEqual({});
    expect(Object.keys(out.output as object)).not.toContain('undefined');
  });

  it('returns undefined for missing source paths', () => {
    const out = previewMapping(
      { firstName: 'A' },
      cfg([{ id: '1', scope: '$', sourcePath: '$.missing', targetPath: '$.X', transforms: [] }]),
    );
    expect(out.output).toEqual({ X: undefined });
  });

  // P0.2 (Task 0.4): prototype-pollution guard on writePath/readPath. A target
  // path containing __proto__/constructor/prototype must never reach
  // Object.prototype. We throw on a dangerous segment so the per-mapping
  // try/catch surfaces an error diagnostic (visible to the author) rather than
  // silently dropping the field.
  describe('prototype-pollution guard', () => {
    it('does not pollute Object.prototype via a __proto__ target path', () => {
      const out = previewMapping(
        { evil: 'pwned' },
        cfg([{ id: 'p1', scope: '$', sourcePath: '$.evil', targetPath: '$.__proto__.polluted', transforms: [] }]),
      );
      // Object.prototype is untouched: a fresh object has no `polluted` key.
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      // The dangerous mapping is rejected as an error diagnostic, not applied.
      expect(out.diagnostics.some((d) => d.mappingId === 'p1' && d.level === 'error')).toBe(true);
      expect(out.output).toEqual({});
    });

    it('does not pollute Object.prototype via a constructor.prototype target path', () => {
      const out = previewMapping(
        { evil: 'pwned' },
        cfg([
          {
            id: 'p2', scope: '$', sourcePath: '$.evil',
            targetPath: '$.constructor.prototype.polluted', transforms: [],
          },
        ]),
      );
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(out.diagnostics.some((d) => d.mappingId === 'p2' && d.level === 'error')).toBe(true);
      expect(out.output).toEqual({});
    });

    it('rejects a __proto__ leaf segment too (not just intermediates)', () => {
      const out = previewMapping(
        { evil: 'pwned' },
        cfg([{ id: 'p3', scope: '$', sourcePath: '$.evil', targetPath: '$.__proto__', transforms: [] }]),
      );
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(out.diagnostics.some((d) => d.mappingId === 'p3' && d.level === 'error')).toBe(true);
    });

    it('readPath does not expose Object.prototype members via __proto__ source path', () => {
      // A run refuses such a path too.
      const out = previewMapping(
        { a: 1 },
        cfg([{ id: 'p4', scope: '$', sourcePath: '$.__proto__.constructor', targetPath: '$.X', transforms: [] }]),
      );
      expect(out).toEqual({ output: {}, diagnostics: [expect.objectContaining({ mappingId: 'p4', level: 'error' })] });
    });
  });

  describe('paths, as a run reads and writes them (runner-009-05)', () => {
    const map = (...pairs: [string, string][]) => pairs.map(([sourcePath, targetPath], i) => ({ id: String(i + 1), scope: '$', sourcePath, targetPath, transforms: [] }));
    const sample = { n: 5, s: 'x', no: null, items: [{ sku: 'A' }, { sku: 'B' }] };

    it('takes an element of an array, and writes one', () => {
      expect(previewMapping(sample, cfg(map(['$.items[1].sku', '$.second'], ['$.items[0]', '$.first'], ['$.n', '$.list[1].count'], ['$.items.0', '$.no']))))
        .toEqual({ output: { second: 'B', first: { sku: 'A' }, list: [undefined, { count: 5 }] }, diagnostics: [expect.objectContaining({ mappingId: '4', level: 'error' })] });
    });

    it('finds nothing at a name in an array, or at an index in an object', () => {
      expect(previewMapping(sample, cfg(map(['$.items.length', '$.count'], ['$.items[0][0]', '$.first']))).output).toEqual({});
    });

    it.each([['$.n', 'a number'], ['$.s', 'a string'], ['$.no', 'empty'], ['$.missing', 'empty']])('refuses to write below what holds a value already: %s', (source, what) => {
      const out = previewMapping(sample, cfg(map([source, '$.a'], ['$.s', '$.a.b'])));
      expect(out.diagnostics).toEqual([{ mappingId: '2', level: 'error', message: `'$.a' is ${what} already, so nothing can be written to '$.a.b'` }]);
    });

    it.each(['$', '$.a-b', '$.list[20000]', 'a'])('refuses the target %s', (target) => {
      expect(previewMapping(sample, cfg(map(['$.n', target]))).diagnostics).toEqual([expect.objectContaining({ level: 'error' })]);
    });

    it('says which mapping uses a template with a path that is none', () => {
      const out = previewMapping(sample, { ...cfg(map(['$.$dynamic.t', '$.t'])), dynamicFields: [{ id: '1', name: 't', scope: '$', outputType: 'string', kind: 'template', template: { tokens: [{ kind: 'fieldRef', path: '$.a b' }] } }] });
      expect(out).toEqual({ output: {}, diagnostics: [expect.objectContaining({ mappingId: '1', level: 'error' })] });
    });
  });

  it('fills in template fields, also those that use another, and leaves out what only a run can tell (web-039-06)', () => {
    const base = { scope: '$', outputType: 'string' as const };
    const map = (name: string) => ({ id: name, scope: '$', sourcePath: `$.$dynamic.${name}`, targetPath: `$.${name}`, transforms: [] });
    const out = previewMapping({ first: 'Ann', address: { city: 'Rome' } }, {
      ...cfg([map('greeting'), map('full'), map('ai'), map('loop')]),
      dynamicFields: [
        { ...base, id: '1', name: 'greeting', kind: 'template', template: { tokens: [{ kind: 'literal', value: 'Hi ' }, { kind: 'fieldRef', path: '$dynamic.full' }] } },
        { ...base, id: '2', name: 'full', kind: 'template', template: { tokens: [{ kind: 'fieldRef', path: '$.first' }, { kind: 'fieldRef', path: '$.address' }] } },
        { ...base, id: '3', name: 'ai', kind: 'llm', llm: { prompt: 'x', bindings: [], model: '' } },
        { ...base, id: '4', name: 'loop', kind: 'template', template: { tokens: [{ kind: 'fieldRef', path: '$dynamic.loop' }] } },
      ],
    });
    expect(out.output).toEqual({ greeting: 'Hi Ann{"city":"Rome"}', full: 'Ann{"city":"Rome"}', ai: undefined, loop: '' });
    expect(out.diagnostics).toEqual([expect.objectContaining({ mappingId: 'ai', level: 'info' })]);
  });

  it('writes into a copy of an object that comes from the sample, as a run does (runner-009-05)', () => {
    const record = { person: { name: 'Ann', home: { city: 'Rome' } } };
    const out = previewMapping(record, cfg([
      { id: '1', scope: '$', sourcePath: '$.person', targetPath: '$.who', transforms: [] },
      { id: '2', scope: '$', sourcePath: '$.person.name', targetPath: '$.who.home.owner', transforms: [] },
    ]));
    expect(out.output).toEqual({ who: { name: 'Ann', home: { city: 'Rome', owner: 'Ann' } } });
    expect(record).toEqual({ person: { name: 'Ann', home: { city: 'Rome' } } });
  });

  it('leaves out only the field whose regular expression has no result yet, or none at all (web-040-05)', () => {
    const regex = { kind: 'builtin' as const, op: BuiltinOpENUM.REGEX_REPLACE, args: { pattern: '(a+)+$', replacement: '' } };
    const config = cfg([
      { id: '1', scope: '$', sourcePath: '$.a', targetPath: '$.slow', transforms: [regex] },
      { id: '2', scope: '$', sourcePath: '$.a', targetPath: '$.plain', transforms: [] },
    ]);
    const pending = previewMapping({ a: 'x' }, config, () => { throw new RegexPending(); });
    expect(pending).toEqual({ output: { plain: 'x' }, diagnostics: [] });
    const never = previewMapping({ a: 'x' }, config, () => { throw new Error('REGEX_REPLACE: took longer than 100 ms'); });
    expect(never).toEqual({ output: { plain: 'x' }, diagnostics: [{ mappingId: '1', level: 'error', message: 'REGEX_REPLACE: took longer than 100 ms' }] });
  });
});
