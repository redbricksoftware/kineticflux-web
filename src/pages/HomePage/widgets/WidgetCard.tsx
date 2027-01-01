import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { SecondaryButton } from '@/components/ui';

interface Props {
  title?: string;
  subtitle?: string;
  headerExtra?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function WidgetCard({ title, subtitle, headerExtra, className, children }: Props) {
  return (
    <section className={cn('rounded-lg border border-border bg-card-bg p-4', className)}>
      {(title || subtitle || headerExtra) && (
        <header className="mb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-semibold text-fg">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[11px] text-muted-fg">{subtitle}</p>}
          </div>
          {headerExtra}
        </header>
      )}
      {children}
    </section>
  );
}

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return <div className={cn('animate-pulse rounded bg-muted', className)} />;
}

interface ErrorBannerProps {
  onRetry?: () => void;
  message?: string;
}

export function ErrorBanner({ onRetry, message }: ErrorBannerProps) {
  const { t } = useTranslation('common');
  return (
    <div className="flex items-center justify-between rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-700/50 dark:bg-red-900/20 dark:text-red-300">
      <span>{message ?? t('dashboard.errorLoad')}</span>
      {onRetry && (
        <SecondaryButton type="button" onClick={onRetry}>
          {t('actions.retry')}
        </SecondaryButton>
      )}
    </div>
  );
}

/** What a widget could not load is missing; what it could not load again stays below this (web-920-02). */
export function WidgetError({ query, message }: { query: { data: unknown; isError: boolean; refetch: () => unknown }; message: string }) {
  const { t } = useTranslation('common');
  if (!query.isError) return null;
  return (
    <div role="alert" className={query.data === undefined ? undefined : 'mb-2'}>
      <ErrorBanner onRetry={() => void query.refetch()} message={query.data === undefined ? message : t('queryState.refreshFailed')} />
    </div>
  );
}

interface EmptyProps {
  children: ReactNode;
}

export function EmptyMessage({ children }: EmptyProps) {
  return <p className="py-6 text-center text-sm text-muted-fg">{children}</p>;
}
