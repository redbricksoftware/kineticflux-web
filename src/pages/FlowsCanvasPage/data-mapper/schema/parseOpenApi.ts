// OpenAPI 3.0 specs are inherently dynamic JSON; using `any` is the pragmatic
// choice here for the two cast sites below. We narrow at the boundaries
// (return type is the typed SchemaTreeDTO).

// js-yaml v5 is pure ESM with NAMED exports only (no default) — `import yaml from`
// crashes the module graph at link time, and since routes.tsx imports
// FlowsCanvasPage eagerly, it blanked the ENTIRE app (every route, incl. /login).
import { load as loadYaml } from 'js-yaml';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';

export interface ParsedOpenApi {
  endpoints: Array<{ path: string; method: string; statuses: string[] }>;
  /** Lookup of (path, method, status) -> SchemaTreeDTO. */
  schemas: Map<string, SchemaTreeDTO>;
  /** The raw spec for re-display / re-parse. */
  raw: unknown;
}

export function parseOpenApi(text: string): ParsedOpenApi {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let doc: any;
  try { doc = JSON.parse(text); } catch { doc = loadYaml(text); }
  if (!doc || typeof doc !== 'object') throw new Error('Empty or invalid OpenAPI document');
  const components = doc.components?.schemas ?? {};

  const endpoints: ParsedOpenApi['endpoints'] = [];
  const schemas = new Map<string, SchemaTreeDTO>();

  for (const [path, ops] of Object.entries(doc.paths ?? {})) {
    if (!ops || typeof ops !== 'object') continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const [method, op] of Object.entries(ops as Record<string, any>)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const responses = (op as any).responses ?? {};
      const statuses: string[] = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const [status, body] of Object.entries(responses as Record<string, any>)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const schema = (body as any).content?.['application/json']?.schema;
        if (!schema) continue;
        const tree = schemaToTree(schema, components);
        if (tree) {
          schemas.set(`${path}|${method.toUpperCase()}|${status}`, tree);
          statuses.push(status);
        }
      }
      if (statuses.length > 0) endpoints.push({ path, method: method.toUpperCase(), statuses });
    }
  }
  return { endpoints, schemas, raw: doc };
}

/**
 * Keys that must never become fields in an inferred schema.
 * Mirrors the same guard in inferSchemaFromSample.ts (web-22-F1).
 * A crafted OpenAPI spec with a "__proto__" property name would otherwise
 * invoke the Object.prototype.__proto__ setter when assigned via bracket
 * notation into a plain-object `fields` record.
 */
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// R3 finding #3: use per-path cycle detection (a path-local visited set),
// not one global set. A single shared `seen` set incorrectly collapses
// legitimate sibling $refs: two different fields that both reference the same
// definition (e.g. Customer) look like a cycle on the second occurrence.
// The fix: `seen` is passed by value via Set spread on each recursive call, so
// siblings each get a fresh copy that only contains the ancestors on *their* path.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function schemaToTree(node: any, components: any, seen = new Set<string>()): SchemaTreeDTO | null {
  if (!node) return null;
  if (node.$ref) {
    const ref = node.$ref as string;
    if (seen.has(ref)) return { kind: 'object', optional: false, fields: {} };  // break true cycles
    const m = ref.match(/^#\/components\/schemas\/(.+)$/);
    if (!m) return null;
    // Create a new set that includes this ref — sibling refs won't see it
    const childSeen = new Set(seen);
    childSeen.add(ref);
    return schemaToTree(components[m[1]!], components, childSeen);
  }
  if (node.type === 'object' || node.properties) {
    // Use a null-prototype object (mirrors inferSchemaFromSample.ts) so that a
    // crafted spec with "__proto__" in properties does not invoke the setter.
    // Also skip RESERVED_KEYS as a belt-and-suspenders guard.
    const fields: Record<string, SchemaTreeDTO> = Object.create(null) as Record<string, SchemaTreeDTO>;
    const required = new Set<string>(node.required ?? []);
    for (const [k, v] of Object.entries(node.properties ?? {})) {
      if (RESERVED_KEYS.has(k)) continue; // drop dangerous property names
      const t = schemaToTree(v, components, seen);
      if (t) fields[k] = { ...t, optional: !required.has(k) };
    }
    return { kind: 'object', optional: false, fields };
  }
  if (node.type === 'array') {
    const el = schemaToTree(node.items ?? {}, components, seen) ?? { kind: 'scalar', scalarType: 'null', optional: true };
    return { kind: 'array', optional: false, element: el };
  }
  if (node.type === 'string' || node.type === 'number' || node.type === 'integer' || node.type === 'boolean') {
    const scalarType = node.type === 'integer' ? 'number' : node.type;
    return { kind: 'scalar', scalarType, optional: false };
  }
  return null;
}
