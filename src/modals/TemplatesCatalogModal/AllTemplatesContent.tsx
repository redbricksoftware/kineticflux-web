import { useTranslation } from 'react-i18next';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { TemplateCard } from './TemplateCard';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface AllTemplatesContentProps {
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function AllTemplatesContent({ selectedKey, onSelect }: AllTemplatesContentProps) {
  const { data: templates, isLoading } = useListTemplates();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-foreground">All templates</h2>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground" role="status">Loading templates…</p>
      ) : (templates ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">No templates available yet.</p>
      ) : (
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          role="list"
          aria-label="All templates"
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
