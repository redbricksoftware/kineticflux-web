import { useTranslation } from 'react-i18next';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { SecondaryButton } from '@/components/ui';
import { TemplateCard } from './TemplateCard';
import { BlankFlowCard } from './BlankFlowCard';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface GetStartedContentProps {
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function GetStartedContent({ selectedKey, onSelect }: GetStartedContentProps) {
  const { t } = useTranslation('flows');
  const { data: templates, isPending, isError, refetch } = useListTemplates({ scope: 'PLATFORM' });
  const featured = (templates ?? []).slice(0, 6);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-semibold text-foreground">{t('templates.modal.getStartedHeader')}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {t('templates.modal.getStartedSubtitle')}
        </p>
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
      ) : (
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          role="list"
          aria-label={t('templates.modal.getStartedAriaLabel')}
        >
          {/* Pinned blank-flow card */}
          <div role="listitem" className="h-full">
            <BlankFlowCard
              selected={selectedKey === 'blank'}
              onSelect={() => onSelect(selectedKey === 'blank' ? null : 'blank')}
            />
          </div>

          {/* First 6 platform templates */}
          {featured.map((tpl) => (
            <div key={tpl.templateId} role="listitem" className="h-full">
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
