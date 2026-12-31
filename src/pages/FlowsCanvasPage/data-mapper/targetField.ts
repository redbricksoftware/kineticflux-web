import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { SchemaScalarType, SchemaTreeDTO, SchemaTreeObjectDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { dynamicPath, sourceFields } from './dmUtils';

const SCALARS: SchemaScalarType[] = ['string', 'number', 'boolean', 'null'];
const ANY_OBJECT: SchemaTreeDTO = { kind: 'object', fields: {}, optional: true };
const scalar = (scalarType: SchemaScalarType): SchemaTreeDTO => ({ kind: 'scalar', scalarType, optional: true });
const listOf = (element: SchemaTreeDTO): SchemaTreeDTO => ({ kind: 'array', element, optional: true });

/** What a target field can be. A run checks each item of a list, so a list says of what. */
const TYPES = new Map<string, SchemaTreeDTO>([
  ...SCALARS.map((type) => [type, scalar(type)] as const),
  ['object', ANY_OBJECT],
  ...(['string', 'number', 'boolean'] as const).map((type) => [`${type}[]`, listOf(scalar(type))] as const),
  ['object[]', listOf(ANY_OBJECT)],
]);

export const TARGET_TYPES: readonly string[] = [...TYPES.keys()];

export const typeNameOf = (type: SchemaTreeDTO): string => {
  if (type.kind === 'array') return `${typeNameOf(type.element)}[]`;
  return type.kind === 'scalar' ? type.scalarType : type.kind;
};

export const ofType = (typeName: string, optional: boolean): SchemaTreeDTO => ({ ...(TYPES.get(typeName) ?? scalar('string')), optional });

/**
 * The type for a target field that takes a source field as it is. A run fails when the value has another type,
 * and the source is known from one sample only. So nothing is said about the inside of an object, and what
 * was empty in the sample gets the usual type.
 */
function typeToTake(source: SchemaTreeDTO): SchemaTreeDTO {
  if (source.kind === 'object') return ANY_OBJECT;
  if (source.kind === 'scalar') return source.scalarType === 'null' ? scalar('string') : scalar(source.scalarType);
  const isUnknown = source.element.kind === 'scalar' && source.element.scalarType === 'null';
  return listOf(isUnknown ? ANY_OBJECT : typeToTake(source.element));
}

/** The target with a new field for this source path, and the name of the field. Null for a path that is not there. */
export function withFieldFor(
  sourcePath: string,
  source: SchemaTreeDTO,
  dynamicFields: DynamicFieldDTO[],
  target: SchemaTreeObjectDTO,
): { target: SchemaTreeObjectDTO; name: string } | null {
  const dynamic = dynamicFields.find((f) => f.scope === '$' && dynamicPath(f.name) === sourcePath);
  const from = dynamic
    ? { names: [dynamic.name], type: scalar(dynamic.outputType) }
    : sourceFields(source).find((f) => f.path === sourcePath);
  if (!from) return null;
  const isTaken = (name: string) => Object.hasOwn(target.fields, name);
  // `name`, then `seller_name`, then with a number.
  const full = from.names.join('_');
  let name = [...from.names.keys()].map((i) => from.names.slice(-1 - i).join('_')).find((n) => !isTaken(n)) ?? full;
  for (let i = 2; isTaken(name); i++) name = `${full}_${i}`;
  return { name, target: { ...target, fields: { ...target.fields, [name]: typeToTake(from.type) } } };
}
