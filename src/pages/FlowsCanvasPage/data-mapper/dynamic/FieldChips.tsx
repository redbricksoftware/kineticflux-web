import { SecondaryButton } from '@/components/ui';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { isReadablePath } from '../dmUtils.js';
import { UnusableFields } from '../panes/UnusableFields.js';

/** An array as a whole: a run cannot read `[*]` here. */
function leafPaths(node: SchemaTreeDTO, prefix = '$'): string[] {
  if (node.kind !== 'object') return [prefix];
  return Object.entries(node.fields).flatMap(([key, child]) => leafPaths(child, `${prefix}.${key}`));
}

const shown = (path: string) => path.replace(/^\$\.?/, '') || path;

/** One button for each field of the source that a run can read, which inserts its path. */
export function FieldChips({ sourceSchema, onInsert }: { sourceSchema: SchemaTreeDTO; onInsert: (path: string) => void }) {
  const all = leafPaths(sourceSchema);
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
