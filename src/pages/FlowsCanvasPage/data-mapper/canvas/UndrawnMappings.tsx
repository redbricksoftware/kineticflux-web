import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DeleteButton } from '@/components/ui';
import type { FieldMappingDTO } from '@kineticflux/shared-dto/components/data-mapper/field-mapping.dto';

interface Props {
  mappings: FieldMappingDTO[];
  sourcePaths: ReadonlySet<string>;
  targetPaths: ReadonlySet<string>;
  onRemove: (id: string) => void;
}

/** The mappings that a run tries to carry out although no line can stand for them: one of their fields is in no list. */
export function UndrawnMappings({ mappings, sourcePaths, targetPaths, onRemove }: Props) {
  const { t } = useTranslation('canvas');
  const undrawn = mappings.filter((m) => m.scope === '$' && !(sourcePaths.has(m.sourcePath) && targetPaths.has(m.targetPath)));
  if (undrawn.length === 0) return null;
  return (
    <div className="absolute inset-x-2 bottom-2 max-h-40 overflow-auto rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
      <p>{t('dataMapper.undrawn.title')}</p>
      <ul>
        {undrawn.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-2">
            <span className="font-mono wrap-anywhere">{`${m.sourcePath} → ${m.targetPath}`}</span>
            <DeleteButton
              type="button"
              onClick={() => onRemove(m.id)}
              aria-label={t('dataMapper.undrawn.remove', { source: m.sourcePath, target: m.targetPath })}
            >
              <Trash2 data-slot="icon" size={12} />
            </DeleteButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
