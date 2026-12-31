import type { DynamicFieldDTO } from '@kineticflux/shared-dto/components/data-mapper/dynamic-field.dto';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { dynamicPath, sourceFields } from '../dmUtils';
import type { JsScope } from './jsCompletion';

/**
 * What a run gives to the code: `$source` is the record with the dynamic fields in `$dynamic`, and `value`
 * is what the line starts from. The code of a dynamic field has no line, and so no `value`.
 */
export function jsScopeOf(source: SchemaTreeDTO, dynamicFields: DynamicFieldDTO[], sourcePath?: string): JsScope {
  const dynamic = dynamicFields.filter((f) => f.scope === '$');
  const shapes = dynamic.map((f): [string, SchemaTreeDTO] => [f.name, { kind: 'scalar', scalarType: f.outputType, optional: false }]);
  const $source: SchemaTreeDTO =
    source.kind === 'object' && shapes.length > 0
      ? { ...source, fields: { ...source.fields, $dynamic: { kind: 'object', optional: false, fields: Object.fromEntries(shapes) } } }
      : source;
  if (sourcePath === undefined) return { $source };
  const value =
    sourcePath === '$'
      ? $source
      : (shapes.find(([name]) => dynamicPath(name) === sourcePath)?.[1] ?? sourceFields(source).find((f) => f.path === sourcePath)?.type ?? null);
  return { value, $source };
}
