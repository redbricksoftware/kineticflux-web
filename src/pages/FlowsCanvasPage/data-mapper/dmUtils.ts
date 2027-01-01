/**
 * R3 finding #20: centralized data-mapper utilities shared across the module.
 * Eliminates duplication of `emptyObjectTree`, `cryptoRandomId` and what the editor knows about paths.
 */

import { DATA_PATH_SEGMENT, formatDataPath } from '@kineticflux/shared-dto/components/data-mapper/dataPath';
import type { PathStep } from '@kineticflux/shared-dto/template-expressions/grammar';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/data-mapper-config.dto';
import type { AiConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/ai-config.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { jsonPathRead } from './jsonPath';

/** Canonical empty object schema tree. */
export function emptyObjectTree(): SchemaTreeDTO {
  return { kind: 'object', optional: false, fields: {} };
}

/**
 * Generate a crypto-random mapping/field id.
 * Falls back gracefully in environments without `crypto.randomUUID`.
 */
export function cryptoRandomId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'm_' + Math.random().toString(36).slice(2, 10);
}

/** The value at a path, for the editor. Undefined for a path that a run cannot read. */
export function readPathUi(value: unknown, path: string): unknown {
  return isReadablePath(path) && !path.startsWith('$dynamic') ? jsonPathRead(value, path) : undefined;
}

const DYNAMIC_NAME = '(?!(?:__proto__|constructor|prototype)(?![A-Za-z0-9_$]))[A-Za-z_$][A-Za-z0-9_$]*';
const IS_DYNAMIC_NAME = new RegExp(`^${DYNAMIC_NAME}$`);
const READABLE_PATH = new RegExp(`^(?:\\$${DATA_PATH_SEGMENT}*|\\$dynamic\\.${DYNAMIC_NAME})$`);

/** Whether a dynamic field can have this name. JavaScript and the placeholders read it as an identifier. */
export const isDynamicName = (name: string): boolean => IS_DYNAMIC_NAME.test(name);

/** Whether a run can read this path. */
export const isReadablePath = (path: string): boolean => READABLE_PATH.test(path);

/**
 * The path of a field by the names that lead to it. A name with a brace has none, nor have `__proto__`,
 * `constructor` and `prototype`: what comes back for them is not readable, so that a line to it is
 * reported and not lost.
 */
export const fieldPath = (...names: string[]): string =>
  formatDataPath(names.map((name) => ({ kind: 'prop', name }))) ?? `$.${names.join('.')}`;

/** Whether a path can lead to a field of this name. */
export const isFieldName = (name: string): boolean => isReadablePath(fieldPath(name));

/** Where a mapping finds the value of a dynamic field. */
export const dynamicPath = (name: string): string => `$.$dynamic.${name}`;

/** The paths of the fields that a line can lead to. */
export const fieldPaths = (schema: SchemaTreeDTO): string[] =>
  schema.kind === 'object' ? Object.keys(schema.fields).map((name) => fieldPath(name)).filter(isReadablePath) : [];

export interface SourceField {
  names: string[];
  path: string;
  type: SchemaTreeDTO;
  ancestorPaths: string[];
}

/**
 * The fields that a line can start from: those of the source, those inside of its objects,
 * and the fields of the first item of an array of objects.
 * Nothing is inside of a field that a run cannot read.
 */
export function sourceFields(
  schema: SchemaTreeDTO,
  names: string[] = [],
  steps: PathStep[] = [],
  ancestorPaths: string[] = [],
): SourceField[] {
  if (schema.kind !== 'object') return [];
  return Object.entries(schema.fields).flatMap(([name, type]) => {
    const fieldNames = [...names, name];
    const fieldSteps: PathStep[] = [...steps, { kind: 'prop', name }];
    const path = formatDataPath(fieldSteps) ?? `$.${fieldNames.join('.')}`;
    const field: SourceField = { names: fieldNames, path, type, ancestorPaths };
    if (!isReadablePath(field.path)) return [field];
    const nextAncestors = [...ancestorPaths, field.path];
    if (type.kind === 'object') {
      return [field, ...sourceFields(type, fieldNames, fieldSteps, nextAncestors)];
    }
    if (type.kind === 'array' && type.element.kind === 'object') {
      return [field, ...sourceFields(type.element, fieldNames, [...fieldSteps, { kind: 'index', index: 0 }], nextAncestors)];
    }
    return [field];
  });
}

/** `path` after the field `from` became `to`, or was removed (null). */
export function movedPath(path: string, from: string, to: string | null): string | null {
  const inside = path === from || path.startsWith(`${from}.`) || path.startsWith(`${from}[`);
  if (!inside) return path;
  return to === null ? null : to + path.slice(from.length);
}

/** The config with the dynamic field `from` called `to` wherever it is used: paths, placeholders and JavaScript. */
export function withDynamicFieldRenamed(config: DataMapperConfigDTO, from: string, to: string): DataMapperConfigDTO {
  const use = new RegExp(`(?<![A-Za-z0-9_$])(\\$dynamic\\??\\.)${from.replace(/\W/g, '\\$&')}(?![A-Za-z0-9_$])`, 'g');
  const renamed = (text: string) => text.replace(use, (_, start: string) => start + to);
  return {
    ...config,
    mappings: config.mappings.map((m) => ({
      ...m,
      sourcePath: renamed(m.sourcePath),
      transforms: m.transforms.map((s) => (s.kind === 'js' ? { ...s, source: renamed(s.source) } : s)),
    })),
    dynamicFields: config.dynamicFields.map((f) => ({
      ...f,
      ...(f.template && { template: { tokens: f.template.tokens.map((k) => (k.kind === 'fieldRef' ? { ...k, path: renamed(k.path) } : k)) } }),
      ...(f.js && { js: { ...f.js, source: renamed(f.js.source) } }),
      ...(f.llm && { llm: { ...f.llm, prompt: renamed(f.llm.prompt), bindings: f.llm.bindings.map(renamed) } }),
    })),
    ...(config.ai && {
      ai: {
        ...config.ai,
        prompt: renamed(config.ai.prompt),
        bindings: config.ai.bindings === 'wholePayload' ? config.ai.bindings : config.ai.bindings.map(renamed),
      },
    }),
  };
}

const placeholdersOf = (prompt: string): string[] => [...new Set([...prompt.matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1]!.trim()))];

/** The placeholders of a dynamic field's prompt that a run can fill in. It fills in only those that `bindings` lists. */
export const bindingsOf = (prompt: string): string[] => placeholdersOf(prompt).filter(isReadablePath);

/** The same for the prompt of the AI mode, where a run has no dynamic fields. */
export const aiBindingsOf = (prompt: string): string[] => bindingsOf(prompt).filter((path) => !/^\$(?:\.\$)?dynamic(?![A-Za-z0-9_$])/.test(path));

/** The placeholders that reach the model as they are written. With the whole payload, that is each of them. */
export const unfilledOf = ({ prompt, bindings }: AiConfigDTO): string[] => {
  const filled = bindings === 'wholePayload' ? [] : aiBindingsOf(prompt);
  return placeholdersOf(prompt).filter((path) => !filled.includes(path));
};
