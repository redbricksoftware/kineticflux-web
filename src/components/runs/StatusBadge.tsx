import { useTranslation } from 'react-i18next';
import { RunStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums/flowRun.enum';
import { cn } from '@/lib/utils';

export const STATUS_STYLES: Record<RunStatusENUM, string> = {
  [RunStatusENUM.RUNNING]:   'bg-amber-100  text-amber-700  dark:bg-amber-900/40  dark:text-amber-300',
  [RunStatusENUM.QUEUED]:    'bg-blue-100   text-blue-700   dark:bg-blue-900/40   dark:text-blue-300',
  [RunStatusENUM.SUCCEEDED]: 'bg-green-100  text-green-700  dark:bg-green-900/40  dark:text-green-300',
  [RunStatusENUM.FAILED]:    'bg-red-100    text-red-700    dark:bg-red-900/40    dark:text-red-300',
  [RunStatusENUM.TIMED_OUT]: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
  [RunStatusENUM.CANCELLED]: 'bg-zinc-100   text-zinc-600   dark:bg-zinc-800      dark:text-zinc-400',
};

const STATUS_KEY: Record<RunStatusENUM, string> = {
  [RunStatusENUM.RUNNING]:   'status.running',
  [RunStatusENUM.QUEUED]:    'status.queued',
  [RunStatusENUM.SUCCEEDED]: 'status.success',
  [RunStatusENUM.FAILED]:    'status.failed',
  [RunStatusENUM.TIMED_OUT]: 'status.timedOut',
  [RunStatusENUM.CANCELLED]: 'status.cancelled',
};

export function useStatusLabels(): Record<RunStatusENUM, string> {
  const { t } = useTranslation('runs');
  return {
    [RunStatusENUM.RUNNING]:   t(STATUS_KEY[RunStatusENUM.RUNNING]),
    [RunStatusENUM.QUEUED]:    t(STATUS_KEY[RunStatusENUM.QUEUED]),
    [RunStatusENUM.SUCCEEDED]: t(STATUS_KEY[RunStatusENUM.SUCCEEDED]),
    [RunStatusENUM.FAILED]:    t(STATUS_KEY[RunStatusENUM.FAILED]),
    [RunStatusENUM.TIMED_OUT]: t(STATUS_KEY[RunStatusENUM.TIMED_OUT]),
    [RunStatusENUM.CANCELLED]: t(STATUS_KEY[RunStatusENUM.CANCELLED]),
  };
}

interface StatusBadgeProps {
  status: RunStatusENUM;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const { t } = useTranslation('runs');
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
        STATUS_STYLES[status],
        className,
      )}
    >
      {t(STATUS_KEY[status])}
    </span>
  );
}
