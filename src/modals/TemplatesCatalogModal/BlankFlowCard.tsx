import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

// ── Types ─────────────────────────────────────────────────────────────────────

interface BlankFlowCardProps {
  selected: boolean;
  onSelect: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function BlankFlowCard({ selected, onSelect }: BlankFlowCardProps) {
  const { t } = useTranslation('flows');
  return (
    // eslint-disable-next-line no-restricted-syntax -- aria-pressed selectable card; no Catalyst intent equivalent
    <button
      type="button"
      data-testid="template-card-blank"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex w-full h-full flex-col overflow-hidden rounded-lg border bg-background text-left transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        selected
          ? 'border-primary ring-2 ring-primary ring-offset-1 shadow-md'
          : 'border-border border-dashed',
      )}
    >
      {/* Strip */}
      <div
        className="flex h-16 items-center justify-center bg-muted"
        aria-hidden="true"
      >
        <Plus size={28} className="text-muted-foreground" />
      </div>

      {/* Text */}
      <div className="flex flex-col gap-1 p-3">
        <span className="text-sm font-medium leading-tight">{t('templates.modal.blankCard.name')}</span>
        <span className="text-xs text-muted-foreground line-clamp-2 leading-snug">
          {t('templates.modal.blankCard.description')}
        </span>
      </div>
    </button>
  );
}
