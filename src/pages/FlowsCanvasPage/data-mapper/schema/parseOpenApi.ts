// js-yaml v5 is pure ESM with NAMED exports only (no default) — `import yaml from`
// crashes the module graph at link time, and since routes.tsx imports
// FlowsCanvasPage eagerly, it blanked the ENTIRE app (every route, incl. /login).
import { load as loadYaml } from 'js-yaml';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';

/** Anything a document may have in a place: it is not checked before it is used. */
type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {});

export interface OpenApiSchema {
  tree: SchemaTreeDTO;
  /** References that lead nowhere in this document. What they stand for is taken over without its fields. */
  unresolved: string[];
  /** True when the schema is nested too far, or too large, to take it over whole. */
  cut: boolean;
}

export interface ParsedOpenApi {
  endpoints: Array<{ path: string; method: string; statuses: string[] }>;
  /** Built on demand: a document can hold far more than anybody picks from it. */
  schemaOf: (path: string, method: string, status: string) => OpenApiSchema | null;
}

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

export function parseOpenApi(text: string): ParsedOpenApi {
  let doc: unknown;
  try { doc = JSON.parse(text); } catch { doc = loadYaml(text); }
  if (!doc || typeof doc !== 'object') throw new Error('Empty or invalid OpenAPI document');

  const endpoints: ParsedOpenApi['endpoints'] = [];
  const schemas = new Map<string, unknown>();
  for (const [path, item] of Object.entries(obj(obj(doc).paths))) {
    for (const [method, operation] of Object.entries(deref(doc, item))) {
      if (!METHODS.includes(method)) continue;
      const statuses: string[] = [];
      for (const [status, response] of Object.entries(obj(obj(operation).responses))) {
        const schema = obj(obj(deref(doc, response).content)['application/json']).schema;
        if (!schema) continue;
        schemas.set(`${path}|${method.toUpperCase()}|${status}`, schema);
        statuses.push(status);
      }
      if (statuses.length > 0) endpoints.push({ path, method: method.toUpperCase(), statuses });
    }
  }
  return {
    endpoints,
    schemaOf: (path, method, status) => {
      const schema = schemas.get(`${path}|${method}|${status}`);
      return schema === undefined ? null : buildTree(doc, schema);
    },
  };
}

/** What a reference inside the document (`#/a/b`) points to. */
function resolve(doc: unknown, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined;
  let at: unknown = doc;
  for (const part of ref.slice(2).split('/')) {
    let key = part;
    try { key = decodeURIComponent(part); } catch { /* a plain % */ }
    key = key.replace(/~1/g, '/').replace(/~0/g, '~');
    if (at === null || typeof at !== 'object' || !Object.prototype.hasOwnProperty.call(at, key)) return undefined;
    at = (at as Json)[key];
  }
  return at;
}

/** A path item or a response, which may be written as a reference (to a reference). */
function deref(doc: unknown, node: unknown): Json {
  let at = obj(node);
  for (let i = 0; i < 10 && typeof at.$ref === 'string'; i++) at = obj(resolve(doc, at.$ref));
  return at;
}

/**
 * Keys that must never become fields in an inferred schema.
 * Mirrors the same guard in inferSchemaFromSample.ts (web-22-F1).
 * A crafted OpenAPI spec with a "__proto__" property name would otherwise
 * invoke the Object.prototype.__proto__ setter when assigned via bracket
 * notation into a plain-object `fields` record.
 */
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const MAX_DEPTH = 10;
/**
 * Schemas that refer to each other grow without bound: every path through them is a branch of
 * its own. A tree beyond this many nodes is built again, less deep, until it fits.
 */
const MAX_NODES = 5_000;

class TooLarge extends Error {}

function buildTree(doc: unknown, schema: unknown): OpenApiSchema {
  for (let maxDepth = MAX_DEPTH; ; maxDepth--) {
    const build: Build = { doc, maxDepth, nodes: 0, unresolved: new Set(), cut: maxDepth < MAX_DEPTH };
    try {
      const tree = toTree(build, schema, new Set(), 0);
      return { tree, unresolved: [...build.unresolved], cut: build.cut };
    } catch (err) {
      if (!(err instanceof TooLarge)) throw err;
      if (maxDepth === 1) return { tree: unknownContent(), unresolved: [], cut: true };
    }
  }
}

interface Build {
  doc: unknown;
  maxDepth: number;
  nodes: number;
  unresolved: Set<string>;
  cut: boolean;
}

/** One schema without its references and compositions. */
interface Flat {
  type?: string;
  /** Each with the references that lead to it. */
  properties: Map<string, { schema: unknown; seen: ReadonlySet<string> }>;
  required: Set<string>;
  items?: { schema: unknown; seen: ReadonlySet<string> };
}

/** An object whose fields nobody knows: it can be mapped as a whole. */
const unknownContent = (): SchemaTreeDTO => ({ kind: 'object', optional: false, fields: Object.create(null) as Record<string, SchemaTreeDTO> });

function count(build: Build): void {
  if (++build.nodes > MAX_NODES) throw new TooLarge();
}

/**
 * `seen` holds the references on the way to this schema, and is not shared between siblings: two
 * fields may be of the same type, and only one that contains itself is a cycle (R3 finding #3).
 */
function flatten(build: Build, node: unknown, seen: ReadonlySet<string>, nesting = 0): Flat {
  count(build);
  const flat: Flat = { properties: new Map(), required: new Set() };
  if (nesting > 50) return flat; // YAML aliases can tie a composition into a knot
  const schema = obj(node);
  if (typeof schema.$ref === 'string') {
    if (seen.has(schema.$ref)) return { ...flat, type: 'object' };
    const target = resolve(build.doc, schema.$ref);
    if (target === undefined) build.unresolved.add(schema.$ref);
    else merge(flat, flatten(build, target, new Set(seen).add(schema.$ref), nesting + 1));
  }
  const own = Array.isArray(schema.type) ? schema.type.find((t) => t !== 'null') : schema.type;
  if (typeof own === 'string') flat.type = own;
  for (const [key, value] of Object.entries(obj(schema.properties))) flat.properties.set(key, { schema: value, seen });
  if (schema.items !== undefined) flat.items = { schema: schema.items, seen };

  if (Array.isArray(schema.allOf)) for (const part of schema.allOf) merge(flat, flatten(build, part, seen, nesting + 1));
  for (const variants of [schema.oneOf, schema.anyOf]) {
    if (!Array.isArray(variants)) continue;
    const parts = variants.filter((v) => obj(v).type !== 'null').map((v) => flatten(build, v, seen, nesting + 1));
    parts.sort((a, b) => b.properties.size - a.properties.size); // fields can be mapped: rather an object than a scalar
    // A field that only some of the variants have, or need, may be missing.
    const needed = [...(parts[0]?.required ?? [])].filter((name) => parts.every((p) => p.required.has(name)));
    for (const part of parts) merge(flat, { ...part, required: new Set() });
    for (const name of needed) flat.required.add(name);
  }
  if (Array.isArray(schema.required)) for (const name of schema.required) if (typeof name === 'string') flat.required.add(name);

  if (!flat.type) {
    const values = Array.isArray(schema.enum) ? schema.enum : 'const' in schema ? [schema.const] : [];
    const value: unknown = values.find((v) => v !== null);
    if (flat.properties.size > 0) flat.type = 'object';
    else if (flat.items) flat.type = 'array';
    else if (value !== undefined) flat.type = Array.isArray(value) ? 'array' : typeof value;
  }
  return flat;
}

function merge(into: Flat, part: Flat): void {
  into.type ??= part.type;
  into.items ??= part.items;
  for (const [key, value] of part.properties) into.properties.set(key, value);
  for (const name of part.required) into.required.add(name);
}

function toTree(build: Build, node: unknown, seen: ReadonlySet<string>, depth: number): SchemaTreeDTO {
  const { type, properties, required, items } = flatten(build, node, seen);
  if (type === 'string' || type === 'boolean' || type === 'number' || type === 'integer') {
    return { kind: 'scalar', scalarType: type === 'integer' ? 'number' : type, optional: false };
  }
  if (type === 'null') return { kind: 'scalar', scalarType: 'null', optional: false };
  const goesOn = type === 'array' ? items !== undefined : properties.size > 0;
  if (goesOn && depth >= build.maxDepth) {
    build.cut = true;
    return unknownContent();
  }
  if (type === 'array') {
    const element: SchemaTreeDTO = items ? toTree(build, items.schema, items.seen, depth + 1) : { kind: 'scalar', scalarType: 'null', optional: true };
    return { kind: 'array', optional: false, element };
  }
  // A null-prototype object (as in inferSchemaFromSample.ts), so that no name reaches a setter.
  const fields = Object.create(null) as Record<string, SchemaTreeDTO>;
  for (const [name, property] of properties) {
    if (RESERVED_KEYS.has(name)) continue;
    fields[name] = { ...toTree(build, property.schema, property.seen, depth + 1), optional: !required.has(name) };
  }
  return { kind: 'object', optional: false, fields };
}
