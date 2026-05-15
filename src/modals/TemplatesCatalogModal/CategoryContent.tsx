import { useTranslation } from 'react-i18next';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { TemplateCard } from './TemplateCard';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CategoryContentProps {
  categoryName: string;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function CategoryContent({ categoryName, selectedKey, onSelect }: CategoryContentProps) {
  const { t } = useTranslation('flows');
  const { data: templates, isLoading } = useListTemplates({ category: categoryName });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-foreground">{categoryName}</h2>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground" role="status">{t('templates.modal.loadingTemplates')}</p>
      ) : (templates ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('templates.modal.noTemplatesInCategory')}</p>
      ) : (
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          role="list"
          aria-label={t('templates.modal.categoryAriaLabel', { name: categoryName })}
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
