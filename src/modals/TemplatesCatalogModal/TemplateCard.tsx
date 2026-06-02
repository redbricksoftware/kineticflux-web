import React from 'react';
import * as LucideIcons from 'lucide-react';
import { FileText } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { TemplateRowDTO } from '@kineticflux/shared-dto/templates/template.entity';
import { resolveGradient } from './gradients';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TemplateCardProps {
  template: TemplateRowDTO;
  selected: boolean;
  onSelect: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function resolveIcon(name: string | null): LucideIcons.LucideIcon {
  if (!name) return FileText;
  const icon = (LucideIcons as Record<string, unknown>)[name];
  if (!icon) return FileText;
  return icon as LucideIcons.LucideIcon;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function TemplateCard({ template, selected, onSelect }: TemplateCardProps) {
  const IconCmp = resolveIcon(template.icon);
  const gradientClass = resolveGradient(template.gradient);

  return (
    // eslint-disable-next-line no-restricted-syntax -- aria-pressed selectable card; no Catalyst intent equivalent
    <button
      type="button"
      data-testid={`template-card-${template.templateId}`}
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
      </div>
    </button>
  );
}
