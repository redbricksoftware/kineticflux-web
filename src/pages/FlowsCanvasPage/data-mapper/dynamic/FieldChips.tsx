import { SecondaryButton } from '@/components/ui';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';

/** An array as a whole: a run cannot read `[*]` here. */
function leafPaths(node: SchemaTreeDTO, prefix = '$'): string[] {
  if (node.kind !== 'object') return [prefix];
  return Object.entries(node.fields).flatMap(([key, child]) => leafPaths(child, `${prefix}.${key}`));
}

/** One button for each field of the source, which inserts its path. */
export function FieldChips({ sourceSchema, onInsert }: { sourceSchema: SchemaTreeDTO; onInsert: (path: string) => void }) {
  const paths = leafPaths(sourceSchema);
  if (paths.length === 0) return null;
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
          {path.replace(/^\$\.?/, '') || path}
        </SecondaryButton>
      ))}
    </div>
  );
}
