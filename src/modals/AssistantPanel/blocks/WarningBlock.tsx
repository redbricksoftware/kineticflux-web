import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { humanizeAssistWarning } from '../humanizeAssistError';

/**
 * Non-fatal advisory from a `warning` stream frame — the turn continues.
 * Deliberately amber rather than `destructive` so it reads as "heads up", not
 * "your request failed"; `ErrorBlock` owns the terminal case.
 */
export function WarningBlock({ code, message }: { code: string; message?: string }) {
  const { t } = useTranslation('assist');
  return (
    <div
      role="status"
      data-testid="assist-warning-block"
      className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
    >
      <div className="flex items-center gap-1.5 font-medium">
        <AlertTriangle size={12} aria-hidden="true" />
        <span>{humanizeAssistWarning(code, t)}</span>
      </div>
      {message !== undefined && (
        <div className="mt-1 text-[10px] opacity-80">
          {code}: {message}
        </div>
      )}
    </div>
  );
}
