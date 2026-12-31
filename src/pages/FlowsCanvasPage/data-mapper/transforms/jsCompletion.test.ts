import { CompletionContext } from '@codemirror/autocomplete';
import { javascript } from '@codemirror/lang-javascript';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { completeFromSchema } from './jsCompletion';
import { jsScopeOf } from './jsScope';

const text: SchemaTreeDTO = { kind: 'scalar', scalarType: 'string', optional: false };
const number: SchemaTreeDTO = { kind: 'scalar', scalarType: 'number', optional: false };
const object = (fields: Record<string, SchemaTreeDTO>): SchemaTreeDTO => ({ kind: 'object', optional: false, fields });
const source = object({
  status: text,
  totals: object({ subtotal: number, 'tax-rate': number }),
  lineItems: { kind: 'array', optional: false, element: object({ unit: text, amount: number }) },
});
const dynamic = { id: 'd', name: 'greeting', scope: '$', outputType: 'string', kind: 'template' } as DynamicFieldDTO;

/** The suggestions where `|` is in the code. */
function at(code: string, sourcePath?: string, explicit = false) {
  const pos = code.indexOf('|');
  const state = EditorState.create({ doc: code.replace('|', ''), extensions: [javascript()] });
  const result = completeFromSchema(() => jsScopeOf(source, [dynamic], sourcePath))(new CompletionContext(state, pos, explicit));
  if (result instanceof Promise) throw new Error('not expected to wait');
  return { state, result, labels: result?.options.map((o) => o.label) ?? [] };
}

describe('suggestions in the code of the mapper', () => {
  it.each([
    ['return $source.|', ['status', 'totals', 'lineItems', '$dynamic']],
    ['return $source.totals.|', ['subtotal', 'tax-rate']],
    ['return $source.totals.su|', ['subtotal', 'tax-rate']],
    ['return $source?.totals?.|', ['subtotal', 'tax-rate']],
    ['return $source["totals"].|', ['subtotal', 'tax-rate']],
    ['return $source.lineItems[0].|', ['unit', 'amount']],
    ['return $source.lineItems.at(-1).|', ['unit', 'amount']],
    ['return $source.lineItems.filter((i) => i.amount > 1).find((i) => i.|)', ['unit', 'amount']],
    ['return $source.lineItems.map(item => item.|', ['unit', 'amount']],
    ['return $source.lineItems.reduce((sum, item) => sum + item.|, 0);', ['unit', 'amount']],
    ['return $source.lineItems.sort((a, b) => a.amount - b.|);', ['unit', 'amount']],
    ['const { x } = value; const t = $source.totals; return t.|;', ['subtotal', 'tax-rate']],
    ['for (const item of $source.lineItems) { item.| }', ['unit', 'amount']],
    ['return ($source.totals ?? {}).|', ['subtotal', 'tax-rate']],
    ['return `${$source.totals.|}`', ['subtotal', 'tax-rate']],
    ['return $source.$dynamic.|', ['greeting']],
    ['return value.|', ['subtotal', 'tax-rate']],
  ])('%s', (code, expected) => {
    expect(at(code, '$.totals').labels).toEqual(expected);
  });

  it('offers what can be done with a text, a number and a list', () => {
    expect(at('return $source.status.|').labels).toEqual(expect.arrayContaining(['length', 'toUpperCase', 'split']));
    expect(at('return $source.totals.subtotal.|').labels).toContain('toFixed');
    expect(at('return $source.lineItems.|').labels).toEqual(expect.arrayContaining(['length', 'map', 'reduce']));
    expect(at('return $source.status.trim().split(",").|').labels).toContain('join');
  });

  it.each([
    'return other.|',
    'return $source.nothing.|',
    'return $source.constructor.|',
    'return "$source.|"',
    '// $source.|',
    '$source.lineItems.map((value) => { const $source = 1; return $source.| })',
    'return ($source) => $source.|',
  ])('offers nothing for %s', (code) => {
    expect(at(code).labels).toEqual([]);
  });

  it('knows the value by where the line starts, and has none in the code of a dynamic field', () => {
    expect(at('return va|', '$.status').labels).toEqual(['value', '$source']);
    expect(at('return value.|', '$.status').labels).toContain('trim');
    expect(at('return value.|', '$.$dynamic.greeting').labels).toContain('trim');
    expect(at('return value.|', '$').labels).toContain('totals');
    expect(at('return value.|', '$.gone').labels).toEqual([]);
    expect(at('return va|').labels).toEqual(['$source']);
  });

  it('offers the names on request where nothing was typed yet', () => {
    expect(at('return |', '$.status').labels).toEqual([]);
    expect(at('return |', '$.status', true).labels).toEqual(['value', '$source']);
  });

  it.each([
    ['return $source.totals.|', 'return $source.totals["tax-rate"]'],
    ['return $source.totals?.ta|', 'return $source.totals?.["tax-rate"]'],
  ])('writes a name that is no identifier in brackets: %s', (code, expected) => {
    const { state, result } = at(code);
    const view = new EditorView({ state });
    const option = result!.options.find((o) => o.label === 'tax-rate')!;
    if (typeof option.apply !== 'function') throw new Error('expected a function');
    option.apply(view, option, result!.from, code.indexOf('|'));
    expect(view.state.doc.toString()).toBe(expected);
    view.destroy();
  });
});
