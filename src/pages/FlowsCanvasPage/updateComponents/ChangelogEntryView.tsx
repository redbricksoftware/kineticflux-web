import { useTranslation } from 'react-i18next';
import type { ComponentChangelogEntry } from '@kineticflux/shared-dto/dist/components/component-changelog.dto';
import { AlertTriangle } from 'lucide-react';

interface Props {
  entry: ComponentChangelogEntry;
}

export function ChangelogEntryView({ entry }: Props) {
  const { t } = useTranslation('canvas');
  return (
    <div className="border-l-2 pl-3 py-2 ml-1 mb-3 border-zinc-300 dark:border-zinc-700">
      <header className="flex items-center gap-2 text-sm font-semibold">
        <span>v{entry.version}</span>
        {entry.breaking && (
          <span className="inline-flex items-center gap-1 rounded bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 px-1.5 py-0.5 text-xs">
            <AlertTriangle size={12} />
            {t('updateComponents.breaking')}
          </span>
        )}
        <span className="text-xs text-zinc-500">{entry.releasedAt}</span>
      </header>
      <p className="text-sm mt-1">{entry.summary}</p>
      {entry.details && (
        <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 whitespace-pre-wrap">
          {entry.details}
        </p>
      )}
    </div>
  );
}
