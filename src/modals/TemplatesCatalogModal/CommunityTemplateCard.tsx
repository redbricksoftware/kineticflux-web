import React, { useState } from 'react';
import { FileText, Flag, ThumbsUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { resolveIcon } from '@/lib/resolveIcon';
import type { CommunityTemplateRowDTO } from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import { resolveGradient } from '@/lib/gradients';
import { IconButton } from '@/components/ui';
import {
  useRateCommunityTemplate,
  useUnrateCommunityTemplate,
} from '@/api/communityTemplates/useCommunityTemplateActions';
import { ReportTemplateDialog } from './ReportTemplateDialog';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CommunityTemplateCardProps {
  template: CommunityTemplateRowDTO;
  selected: boolean;
  onSelect: () => void;
  /** null while the active org isn't resolved yet — thumb/report guard on it. */
  orgId: string | null;
}

// ── Component ─────────────────────────────────────────────────────────────────

// Clone of TemplateCard.tsx's button/gradient/icon skeleton (community-templates
// Task 12) with an added attribution/installs/rating meta line — the community
// row shape (CommunityTemplateRowDTO) is distinct from the legacy TemplateRowDTO
// so this is a sibling component rather than a shared-prop variant of TemplateCard.
//
// Task 14: the root is a `<div role="listitem">` — NOT the selection button
// itself — because the thumb-toggle and report action (added below as a
// footer row) must not nest inside a `<button>` (invalid HTML) and must not
// bubble into card selection when clicked.
export function CommunityTemplateCard({ template, selected, onSelect, orgId }: CommunityTemplateCardProps) {
  const { t } = useTranslation('flows');
  const IconCmp = resolveIcon(template.icon) ?? FileText;
  const gradientClass = resolveGradient(template.gradient);
  const [reportOpen, setReportOpen] = useState(false);

  const rate = useRateCommunityTemplate();
  const unrate = useUnrateCommunityTemplate();
  const thumbPending = rate.isPending || unrate.isPending;

  function handleThumbToggle(e: React.MouseEvent) {
    e.stopPropagation();
    if (!orgId) return;
    if (template.viewerHasThumbsUp) {
      unrate.mutate({ orgId, templateId: template.templateId });
    } else {
      rate.mutate({ orgId, templateId: template.templateId });
    }
  }

  return (
    <div
      role="listitem"
      data-testid={`community-template-card-${template.templateId}`}
      className={cn(
        'flex h-full flex-col overflow-hidden rounded-lg border bg-background transition-shadow hover:shadow-md',
        selected
          ? 'border-primary ring-2 ring-primary ring-offset-1 shadow-md'
          : 'border-border',
      )}
    >
      {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed selectable card; no Catalyst intent equivalent */}
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className="flex w-full flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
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

      {/* Footer action row — sibling of the selection button (not nested
          inside it), so clicking either action here never selects the card. */}
      <div className="flex items-center justify-between border-t border-border px-2 py-1">
        {/* eslint-disable-next-line no-restricted-syntax -- aria-pressed toggle; no Catalyst intent equivalent */}
        <button
          type="button"
          aria-pressed={template.viewerHasThumbsUp}
          aria-label={t(
            template.viewerHasThumbsUp ? 'templates.community.unrate' : 'templates.community.rate',
          )}
          disabled={thumbPending}
          onClick={handleThumbToggle}
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          <ThumbsUp size={14} className={template.viewerHasThumbsUp ? 'fill-current' : undefined} />
        </button>
        <IconButton
          type="button"
          aria-label={t('templates.community.report.action')}
          onClick={(e) => {
            e.stopPropagation();
            setReportOpen(true);
          }}
          className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Flag size={14} />
        </IconButton>
      </div>

      <ReportTemplateDialog
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        orgId={orgId}
        templateId={template.templateId}
      />
    </div>
  );
}
