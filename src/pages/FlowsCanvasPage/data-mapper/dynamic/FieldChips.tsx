import { SecondaryButton } from '@/components/ui';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { fieldPath, isReadablePath } from '../dmUtils.js';
import { UnusableFields } from '../panes/UnusableFields.js';

/** The names that lead to each value. An array as a whole: a run cannot read `[*]` here. */
function leaves(node: SchemaTreeDTO, names: string[] = []): string[][] {
  if (node.kind !== 'object') return [names];
  return Object.entries(node.fields).flatMap(([key, child]) => leaves(child, [...names, key]));
}

const shown = (path: string) => path.replace(/^\$\.?/, '') || path;

/** One button for each field of the source that a run can read, which inserts its path. */
export function FieldChips({ sourceSchema, onInsert }: { sourceSchema: SchemaTreeDTO; onInsert: (path: string) => void }) {
  const all = leaves(sourceSchema).map((names) => fieldPath(...names));
  const paths = all.filter(isReadablePath);
  const unreadable = all.filter((path) => !isReadablePath(path));
  if (all.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {paths.map((path) => (
        <SecondaryButton
          key={path}
          type="button"
          onClick={() => onInsert(path)}
          title={path}
          className="max-w-[200px] truncate font-mono text-xs"
        >
          {shown(path)}
        </SecondaryButton>
      ))}
      <UnusableFields names={unreadable.map(shown)} />
    </div>
  );
}
