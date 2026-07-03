import { Bookmark } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { TemplateCard } from './TemplateCard';
import { TemplatesGridSection } from './TemplatesGridSection';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SavedTemplatesContentProps {
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function SavedTemplatesContent({ selectedKey, onSelect }: SavedTemplatesContentProps) {
  const { t } = useTranslation('flows');
  const { data: templates, isPending, isError, refetch } = useListTemplates({ createdByMe: true });
  const items = templates ?? [];

  return (
    <TemplatesGridSection
      header={
        <>
          <h2 className="text-base font-semibold text-foreground">{t('templates.modal.savedHeader')}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t('templates.modal.savedSubtitle')}</p>
        </>
      }
      isPending={isPending}
      isError={isError}
      onRetry={() => void refetch()}
      isEmpty={items.length === 0}
      emptyState={
        <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
          <Bookmark size={32} className="opacity-40" aria-hidden="true" />
          <p className="text-sm font-medium">{t('templates.modal.noSavedTemplates')}</p>
          <p className="text-xs max-w-xs">
            {t('templates.modal.savedEmpty.hint')}
          </p>
        </div>
      }
      gridAriaLabel={t('templates.modal.savedAriaLabel')}
    >
      {items.map((tpl) => (
        <div key={tpl.templateId} role="listitem">
          <TemplateCard
            template={tpl}
            selected={selectedKey === `tpl:${tpl.templateId}`}
            onSelect={() => {
              const key = `tpl:${tpl.templateId}`;
              onSelect(selectedKey === key ? null : key);
            }}
          />
        </div>
      ))}
    </TemplatesGridSection>
  );
}
