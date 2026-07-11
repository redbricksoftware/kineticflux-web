import React from 'react';
import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { resolveIcon } from '@/lib/resolveIcon';
import type { CommunityTemplateRowDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import { resolveGradient } from '@/lib/gradients';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CommunityTemplateCardProps {
  template: CommunityTemplateRowDTO;
  selected: boolean;
  onSelect: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

// Clone of TemplateCard.tsx's button/gradient/icon skeleton (community-templates
// Task 12) with an added attribution/installs/rating meta line — the community
// row shape (CommunityTemplateRowDTO) is distinct from the legacy TemplateRowDTO
// so this is a sibling component rather than a shared-prop variant of TemplateCard.
export function CommunityTemplateCard({ template, selected, onSelect }: CommunityTemplateCardProps) {
  const { t } = useTranslation('flows');
  const IconCmp = resolveIcon(template.icon) ?? FileText;
  const gradientClass = resolveGradient(template.gradient);

  return (
    // eslint-disable-next-line no-restricted-syntax -- aria-pressed selectable card; no Catalyst intent equivalent
    <button
      type="button"
      data-testid={`community-template-card-${template.templateId}`}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex w-full h-full flex-col overflow-hidden rounded-lg border bg-background text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        selected
          ? 'border-primary ring-2 ring-primary ring-offset-1 shadow-md'
          : 'border-border',
      )}
    >
      {/* Gradient strip */}
      <div
        className={cn('flex h-16 items-center justify-center', gradientClass)}
        aria-hidden="true"
      >
        {React.createElement(IconCmp, { size: 28, className: 'text-white drop-shadow' })}
      </div>

      {/* Text */}
      <div className="flex flex-col gap-1 p-3">
        <span className="text-sm font-medium leading-tight line-clamp-1">
          {template.name}
        </span>
        {template.description && (
          <span className="text-xs text-muted-foreground line-clamp-2 leading-snug">
            {template.description}
          </span>
        )}
        <p className="text-xs text-zinc-500">
          {template.attributionLabel
            ? t('templates.community.byOrg', { org: template.attributionLabel })
            : t('templates.community.anonymous')}
          {' · '}
          {t('templates.community.installs', { count: template.installCount })}
          {' · 👍 '}
          {template.thumbsUpCount}
        </p>
      </div>
    </button>
  );
}
