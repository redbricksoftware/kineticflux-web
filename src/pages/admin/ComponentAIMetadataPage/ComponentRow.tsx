import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  ComponentAIMetadataSourceENUM,
  type ComponentAIMetadataRowDTO,
} from '@/api/component-ai-metadata/types';
import { OrphanBadge } from './OrphanBadge';

interface Props {
  row: ComponentAIMetadataRowDTO;
  onEdit: (row: ComponentAIMetadataRowDTO) => void;
}

function SourcePill({ label, source }: { label: string; source: ComponentAIMetadataSourceENUM }) {
  const styles =
    source === ComponentAIMetadataSourceENUM.DB
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : source === ComponentAIMetadataSourceENUM.MANIFEST
        ? 'border-border bg-muted text-muted-fg'
        : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300';
  return (
    <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${styles}`}>
      {label}: {source}
    </span>
  );
}

export function ComponentRow({ row, onEdit }: Props) {
  const { t } = useTranslation('admin');
  return (
    <div className="flex items-center justify-between rounded-md border border-border bg-card p-3">
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="font-medium">{row.displayName ?? row.componentId}</span>
          {row.category ? (
            <span className="text-xs text-muted-fg">({row.category})</span>
          ) : null}
          {row.isOrphan ? <OrphanBadge /> : null}
        </div>
        <div className="text-[11px] text-muted-fg">{row.componentId}</div>
        <div className="flex gap-2 mt-1">
          <SourcePill label={t('componentAi.summaryLabel')} source={row.summarySource} />
          <SourcePill label={t('componentAi.notesLabel')} source={row.notesSource} />
        </div>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => onEdit(row)}>
          {row.summarySource === ComponentAIMetadataSourceENUM.DB ||
          row.notesSource === ComponentAIMetadataSourceENUM.DB
            ? t('common:actions.edit')
            : t('common:actions.add')}
        </Button>
      </div>
    </div>
  );
}
