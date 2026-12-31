import { insertCompletionText, pickedCompletion, type Completion, type CompletionContext, type CompletionResult, type CompletionSource } from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import type { SyntaxNode } from '@lezer/common';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';

/** What the names mean that a run gives to the code: `value` and `$source`. Null for one whose shape is not known here. */
export type JsScope = Record<string, SchemaTreeDTO | null>;

const scalar = (scalarType: 'string' | 'number' | 'boolean'): SchemaTreeDTO => ({ kind: 'scalar', scalarType, optional: false });
const TEXT = scalar('string');
const NUMBER = scalar('number');
const YES_NO = scalar('boolean');
const TEXTS: SchemaTreeDTO = { kind: 'array', element: TEXT, optional: false };

type Result = SchemaTreeDTO | 'self' | 'element' | null;

const TEXT_METHODS: Record<string, Result> = {
  at: TEXT, charAt: TEXT, concat: TEXT, endsWith: YES_NO, includes: YES_NO, indexOf: NUMBER, lastIndexOf: NUMBER, match: null,
  padEnd: TEXT, padStart: TEXT, repeat: TEXT, replace: TEXT, replaceAll: TEXT, slice: TEXT, split: TEXTS, startsWith: YES_NO,
  substring: TEXT, toLowerCase: TEXT, toUpperCase: TEXT, trim: TEXT, trimEnd: TEXT, trimStart: TEXT,
};
const NUMBER_METHODS: Record<string, Result> = { toFixed: TEXT, toPrecision: TEXT, toString: TEXT };
const ARRAY_METHODS: Record<string, Result> = {
  at: 'element', concat: 'self', every: YES_NO, filter: 'self', find: 'element', findIndex: NUMBER, flat: null, flatMap: null,
  forEach: null, includes: YES_NO, indexOf: NUMBER, join: TEXT, map: null, pop: 'element', reduce: null, reverse: 'self', shift: 'element',
  slice: 'self', some: YES_NO, sort: 'self',
};

function methodsOf(type: SchemaTreeDTO): Record<string, Result> {
  if (type.kind === 'array') return ARRAY_METHODS;
  if (type.kind !== 'scalar') return {};
  if (type.scalarType === 'string') return TEXT_METHODS;
  return type.scalarType === 'number' ? NUMBER_METHODS : {};
}

const own = <T>(record: Record<string, T>, name: string): T | null => (Object.hasOwn(record, name) ? record[name]! : null);
const hasLength = (type: SchemaTreeDTO): boolean => type.kind === 'array' || (type.kind === 'scalar' && type.scalarType === 'string');

function member(type: SchemaTreeDTO | null, name: string): SchemaTreeDTO | null {
  if (type?.kind === 'object') return own(type.fields, name);
  return type && name === 'length' && hasLength(type) ? NUMBER : null;
}

/** The shape of an expression, as far as the schema tells it. Null for the rest. */
function typeOf(node: SyntaxNode | null, state: EditorState, scope: JsScope): SchemaTreeDTO | null {
  if (!node) return null;
  const text = (n: SyntaxNode) => state.sliceDoc(n.from, n.to);
  switch (node.name) {
    case 'VariableName':
      return typeOfName(text(node), node, state, scope);
    case 'ParenthesizedExpression':
      return typeOf(node.firstChild?.nextSibling ?? null, state, scope);
    case 'BinaryExpression':
      return node.getChild('LogicOp') ? (typeOf(node.firstChild, state, scope) ?? typeOf(node.lastChild, state, scope)) : null;
    case 'MemberExpression': {
      const from = typeOf(node.firstChild, state, scope);
      const property = node.getChild('PropertyName');
      if (property) return member(from, text(property));
      const index = node.getChild('[')?.nextSibling;
      if (index?.name === 'String') return member(from, text(index).slice(1, -1));
      return index && from?.kind === 'array' ? from.element : null;
    }
    case 'CallExpression': {
      const called = calledMethod(node, state, scope);
      if (!called) return null;
      const result = own(methodsOf(called.on), called.name);
      if (result === 'self') return called.on;
      if (result === 'element') return called.on.kind === 'array' ? called.on.element : null;
      return result;
    }
    default:
      return null;
  }
}

function calledMethod(call: SyntaxNode, state: EditorState, scope: JsScope): { on: SchemaTreeDTO; name: string } | null {
  const callee = call.firstChild;
  const property = callee?.name === 'MemberExpression' ? callee.getChild('PropertyName') : null;
  const on = property ? typeOf(callee!.firstChild, state, scope) : null;
  return property && on ? { on, name: state.sliceDoc(property.from, property.to) } : null;
}

/** A name that the code itself gives, from the inside out, and then one that the run gives. */
function typeOfName(name: string, at: SyntaxNode, state: EditorState, scope: JsScope): SchemaTreeDTO | null {
  const isName = (n: SyntaxNode) => n.name === 'VariableDefinition' && state.sliceDoc(n.from, n.to) === name;
  for (let around = at.parent; around; around = around.parent) {
    if (around.name === 'ArrowFunction' || around.name === 'FunctionExpression') {
      const place = around.getChild('ParamList')?.getChildren('VariableDefinition').findIndex(isName) ?? -1;
      if (place >= 0) return typeOfParameter(around, place, state, scope);
    } else if (around.name === 'ForStatement') {
      const each = around.getChild('ForOfSpec');
      if (each?.getChildren('VariableDefinition').some(isName)) {
        const list = typeOf(each.lastChild?.name === ')' ? each.lastChild.prevSibling : each.lastChild, state, scope);
        return list?.kind === 'array' ? list.element : null;
      }
    } else if (around.name === 'Block' || around.name === 'Script') {
      for (const declaration of around.getChildren('VariableDeclaration')) {
        const defined = declaration.to <= at.from ? declaration.getChildren('VariableDefinition').find(isName) : undefined;
        if (defined) return defined.nextSibling?.name === 'Equals' ? typeOf(defined.nextSibling.nextSibling, state, scope) : null;
      }
    }
  }
  return own(scope, name);
}

/** What a list hands to a function: `value.items.map((item) => …)`. */
function typeOfParameter(fn: SyntaxNode, place: number, state: EditorState, scope: JsScope): SchemaTreeDTO | null {
  const call = fn.parent?.name === 'ArgList' ? fn.parent.parent : null;
  const called = call?.name === 'CallExpression' ? calledMethod(call, state, scope) : null;
  if (called?.on.kind !== 'array' || !Object.hasOwn(ARRAY_METHODS, called.name)) return null;
  if (called.name === 'sort') return place < 2 ? called.on.element : null;
  return place === (called.name === 'reduce' ? 1 : 0) ? called.on.element : null;
}

const nameOf = (type: SchemaTreeDTO): string => (type.kind === 'scalar' ? type.scalarType : type.kind);
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** `value.first-name` is a subtraction: such a field goes in as `value["first-name"]`. */
const insertInBrackets = (name: string): Completion['apply'] => (view, completion, from, to) => {
  const dot = view.state.sliceDoc(from - 2, from) === '?.' ? from : from - 1;
  view.dispatch({ ...insertCompletionText(view.state, `[${JSON.stringify(name)}]`, dot, to), annotations: pickedCompletion.of(completion) });
};

function membersOf(type: SchemaTreeDTO): Completion[] {
  const fields = type.kind === 'object' ? Object.entries(type.fields) : [];
  return [
    ...fields.map(([name, field]): Completion => ({
      label: name,
      type: 'property',
      detail: nameOf(field) + (field.optional ? '?' : ''),
      boost: 1,
      ...(!IDENTIFIER.test(name) && { apply: insertInBrackets(name) }),
    })),
    ...(hasLength(type) ? [{ label: 'length', type: 'property', detail: 'number' }] : []),
    ...Object.keys(methodsOf(type)).map((name): Completion => ({ label: name, type: 'method', detail: '()' })),
  ];
}

/** Suggests the fields of the source, and what can be done with each kind of value. */
export function completeFromSchema(scope: () => JsScope): CompletionSource {
  return ({ state, pos, explicit }: CompletionContext): CompletionResult | null => {
    const node = syntaxTree(state).resolveInner(pos, -1);
    const inMember = node.parent?.name === 'MemberExpression' && ['PropertyName', '.', '?.'].includes(node.name);
    if (inMember) {
      const type = typeOf(node.parent!.firstChild, state, scope());
      const options = type ? membersOf(type) : [];
      return options.length > 0 ? { from: node.name === 'PropertyName' ? node.from : pos, options, validFor: /^[\w$]*$/ } : null;
    }
    const isName = node.name === 'VariableName';
    if (!isName && !(explicit && ['Script', 'Block', 'ReturnStatement', 'ArgList', 'ParenthesizedExpression'].includes(node.name))) return null;
    const options = Object.entries(scope()).map(([name, type]): Completion => ({ label: name, type: 'variable', boost: 2, ...(type && { detail: nameOf(type) }) }));
    return { from: isName ? node.from : pos, options, validFor: /^[\w$]*$/ };
  };
}
