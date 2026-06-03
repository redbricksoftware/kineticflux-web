import { Bookmark } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { SecondaryButton } from '@/components/ui';
import { TemplateCard } from './TemplateCard';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SavedTemplatesContentProps {
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function SavedTemplatesContent({ selectedKey, onSelect }: SavedTemplatesContentProps) {
  const { t } = useTranslation('flows');
  const { data: templates, isPending, isError, refetch } = useListTemplates({ createdByMe: true });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-foreground">{t('templates.modal.savedHeader')}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{t('templates.modal.savedSubtitle')}</p>
      </div>

      {isPending ? (
        <p className="text-sm text-muted-foreground" role="status">{t('templates.modal.loadingTemplates')}</p>
      ) : isError ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-destructive">{t('templates.modal.errorLoad')}</p>
          <SecondaryButton type="button" onClick={() => void refetch()}>
            {t('templates.modal.retry')}
          </SecondaryButton>
        </div>
      ) : (templates ?? []).length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
          <Bookmark size={32} className="opacity-40" aria-hidden="true" />
          <p className="text-sm font-medium">{t('templates.modal.noSavedTemplates')}</p>
          <p className="text-xs max-w-xs">
            {t('templates.modal.savedEmpty.hint')}
          </p>
        </div>
      ) : (
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          role="list"
          aria-label={t('templates.modal.savedAriaLabel')}
        >
          {(templates ?? []).map((tpl) => (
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
        </div>
      )}
    </div>
  );
}
