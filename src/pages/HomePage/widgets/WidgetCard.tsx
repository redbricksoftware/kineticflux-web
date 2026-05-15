import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

interface Props {
  title?: string;
  headerExtra?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function WidgetCard({ title, headerExtra, className, children }: Props) {
  return (
    <section className={cn('rounded-lg border border-border bg-card-bg p-4', className)}>
      {(title || headerExtra) && (
        <header className="mb-3 flex items-center justify-between">
          {title ? <h2 className="text-sm font-semibold text-fg">{title}</h2> : <span />}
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
        <button type="button" onClick={onRetry} className="rounded px-2 py-1 font-medium underline-offset-2 hover:underline">
          {t('actions.retry')}
        </button>
      )}
    </div>
  );
}

interface EmptyProps {
  children: ReactNode;
}

export function EmptyMessage({ children }: EmptyProps) {
  return <p className="py-6 text-center text-sm text-muted-fg">{children}</p>;
}
