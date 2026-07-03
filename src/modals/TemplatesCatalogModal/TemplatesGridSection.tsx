import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SecondaryButton } from '@/components/ui';

// WEB-QUAL-002: AllTemplatesContent, CategoryContent, SavedTemplatesContent,
// and GetStartedContent duplicated the same loading/error/grid skeleton.
// This component owns that shared skeleton; each caller supplies its own
// header, empty state (when applicable), grid aria-label, and grid items.

export interface TemplatesGridSectionProps {
  header: ReactNode;
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
  /** When true, `emptyState` renders instead of the grid. */
  isEmpty: boolean;
  emptyState?: ReactNode;
  gridAriaLabel: string;
  children: ReactNode;
}

export function TemplatesGridSection({
  header,
  isPending,
  isError,
  onRetry,
  isEmpty,
  emptyState,
  gridAriaLabel,
  children,
}: TemplatesGridSectionProps) {
  const { t } = useTranslation('flows');

  return (
    <div className="flex flex-col gap-4">
      <div>{header}</div>

      {isPending ? (
        <p className="text-sm text-muted-foreground" role="status">{t('templates.modal.loadingTemplates')}</p>
      ) : isError ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-destructive">{t('templates.modal.errorLoad')}</p>
          <SecondaryButton type="button" onClick={onRetry}>
            {t('templates.modal.retry')}
          </SecondaryButton>
        </div>
      ) : isEmpty ? (
        emptyState
      ) : (
        <div
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
          role="list"
          aria-label={gridAriaLabel}
        >
          {children}
        </div>
      )}
    </div>
  );
}
