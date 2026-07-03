import { useTranslation } from 'react-i18next';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { TemplateCard } from './TemplateCard';
import { TemplatesGridSection } from './TemplatesGridSection';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CategoryContentProps {
  categoryName: string;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function CategoryContent({ categoryName, selectedKey, onSelect }: CategoryContentProps) {
  const { t } = useTranslation('flows');
  const { data: templates, isPending, isError, refetch } = useListTemplates({ category: categoryName });
  const items = templates ?? [];

  return (
    <TemplatesGridSection
      header={<h2 className="text-base font-semibold text-foreground">{categoryName}</h2>}
      isPending={isPending}
      isError={isError}
      onRetry={() => void refetch()}
      isEmpty={items.length === 0}
      emptyState={<p className="text-sm text-muted-foreground">{t('templates.modal.noTemplatesInCategory')}</p>}
      gridAriaLabel={t('templates.modal.categoryAriaLabel', { name: categoryName })}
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
