import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Input,
  PageHeader,
  LoadingState,
  LoadFailed,
  RefreshFailed,
} from '@/components/ui';
import { useListComponentAIMetadata } from '@/api/component-ai-metadata/useListComponentAIMetadata';
import { useUpsertComponentAIMetadata } from '@/api/component-ai-metadata/useUpsertComponentAIMetadata';
import { useDeleteComponentAIMetadata } from '@/api/component-ai-metadata/useDeleteComponentAIMetadata';
import type {
  ComponentAIMetadataRowDTO,
  UpsertPayload,
} from '@/api/component-ai-metadata/types';
import { ComponentRow } from './ComponentRow';
import { EditMetadataDialog } from './EditMetadataDialog';

export function ComponentAIMetadataPage() {
  const { t } = useTranslation('admin');
  const list = useListComponentAIMetadata();
  const upsert = useUpsertComponentAIMetadata();
  const remove = useDeleteComponentAIMetadata();

  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<ComponentAIMetadataRowDTO | null>(null);

  const visible = useMemo(() => {
    const rows = list.data ?? [];
    if (!filter) return rows;
    const f = filter.toLowerCase();
    return rows.filter(
      (r) =>
        (r.displayName ?? '').toLowerCase().includes(f) ||
        r.componentId.toLowerCase().includes(f),
    );
  }, [list.data, filter]);

  const handleSave = async (componentId: string, body: UpsertPayload) => {
    await upsert.mutateAsync({ componentId, body });
    setEditing(null);
  };

  const handleDelete = async (componentId: string) => {
    await remove.mutateAsync(componentId);
    setEditing(null);
  };

  return (
    <div className="flex flex-col gap-4 p-6">
      <PageHeader
        title={t('componentAi.pageTitle')}
        description={t('componentAi.pageSubtitle')}
      />

      <Input
        type="search"
        placeholder={t('componentAi.filterPlaceholder')}
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        className="max-w-sm"
      />

      <RefreshFailed query={list} />
      {list.isLoading ? (
        <LoadingState label={t('componentAi.loadingComponents')} />
      ) : list.isError && !list.data ? (
        <LoadFailed query={list} title={t('componentAi.failedToLoad')} />
      ) : (
        <div className="flex flex-col gap-2">
          {visible.map((row) => (
            <ComponentRow key={row.componentId} row={row} onEdit={setEditing} />
          ))}
        </div>
      )}

      <EditMetadataDialog
        row={editing}
        onClose={() => setEditing(null)}
        onSave={handleSave}
        onDelete={handleDelete}
        isSaving={upsert.isPending}
        isDeleting={remove.isPending}
      />
    </div>
  );
}
