import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useListTemplates } from '@/api/templates/useListTemplates';
import { TemplateCard } from './TemplateCard';
import { BlankFlowCard } from './BlankFlowCard';
import { TemplatesGridSection } from './TemplatesGridSection';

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
  const noTemplates = !isPending && !isError && featured.length === 0;
  const autoSelectedRef = useRef(false);

  useEffect(() => {
    if (noTemplates && selectedKey === null && !autoSelectedRef.current) {
      autoSelectedRef.current = true;
      onSelect('blank');
    }
  }, [noTemplates, selectedKey, onSelect]);

  return (
    <TemplatesGridSection
      header={
        <>
          <h2 className="text-base font-semibold text-foreground">{t('templates.modal.getStartedHeader')}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {noTemplates
              ? t('templates.modal.getStartedSubtitleBlankOnly')
              : t('templates.modal.getStartedSubtitle')}
          </p>
        </>
      }
      isPending={isPending}
      isError={isError}
      onRetry={() => void refetch()}
      // The pinned blank-flow card always renders, so this section is never empty.
      isEmpty={false}
      gridAriaLabel={t('templates.modal.getStartedAriaLabel')}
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
    </TemplatesGridSection>
  );
}
