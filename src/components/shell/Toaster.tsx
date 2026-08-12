import { useTranslation } from 'react-i18next';
import { useAlertStore } from '@/stores/alertStore';
import { cn } from '@/lib/utils';

export function Toaster() {
  const { alerts, dismiss } = useAlertStore();
  const { t } = useTranslation('errors');
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-50 flex flex-col gap-2">
      {alerts.map((a) => (
        <div
          key={a.id}
          role="alert"
          aria-label={a.title}
          className={cn(
            'pointer-events-auto flex max-w-sm items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg',
            a.variant === 'success' && 'border-green-500/20 bg-green-50 text-green-900 dark:bg-green-950/30 dark:text-green-300',
            a.variant === 'error' && 'border-red-500/20 bg-red-50 text-red-900 dark:bg-red-950/30 dark:text-red-300',
            a.variant === 'warning' && 'border-amber-500/20 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-300',
            a.variant === 'info' && 'border-zinc-950/10 bg-white text-zinc-950 dark:border-white/10 dark:bg-zinc-900 dark:text-white',
          )}
          onClick={() => dismiss(a.id)}
        >
          <div className="min-w-0 flex-1 cursor-pointer">
            <div className="font-medium">{a.title}</div>
            {a.description && <div className="mt-1 text-xs opacity-80">{a.description}</div>}
          </div>
          {a.action && (
            <button
              type="button"
              className="shrink-0 text-xs font-semibold underline underline-offset-2 hover:opacity-80"
              onClick={(e) => {
                e.stopPropagation();
                a.action?.onClick();
              }}
            >
              {a.action.label}
            </button>
          )}
          <button
            type="button"
            aria-label={t('modal.close')}
            className="shrink-0 text-xs opacity-60 hover:opacity-100"
            onClick={(e) => {
              e.stopPropagation();
              dismiss(a.id);
            }}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
