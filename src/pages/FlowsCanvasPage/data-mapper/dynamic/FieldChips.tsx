import { useTranslation } from 'react-i18next';
import { SecondaryButton } from '@/components/ui';
import type { SchemaTreeDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-tree.dto';
import { isReadablePath } from '../dmUtils.js';

/** An array as a whole: a run cannot read `[*]` here. */
function leafPaths(node: SchemaTreeDTO, prefix = '$'): string[] {
  if (node.kind !== 'object') return [prefix];
  return Object.entries(node.fields).flatMap(([key, child]) => leafPaths(child, `${prefix}.${key}`));
}

const shown = (path: string) => path.replace(/^\$\.?/, '') || path;

/** One button for each field of the source that a run can read, which inserts its path. */
export function FieldChips({ sourceSchema, onInsert }: { sourceSchema: SchemaTreeDTO; onInsert: (path: string) => void }) {
  const { t } = useTranslation('canvas');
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
      {unreadable.length > 0 && (
        <p className="basis-full text-xs text-zinc-500 dark:text-zinc-400">
          {t('dataMapper.unreadableFields', { fields: unreadable.map(shown).join(', ') })}
        </p>
      )}
    </div>
  );
}
