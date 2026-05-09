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

export const STATUS_LABELS: Record<RunStatusENUM, string> = {
  [RunStatusENUM.RUNNING]:   'Running',
  [RunStatusENUM.QUEUED]:    'Queued',
  [RunStatusENUM.SUCCEEDED]: 'Completed',
  [RunStatusENUM.FAILED]:    'Error',
  [RunStatusENUM.TIMED_OUT]: 'Timed out',
  [RunStatusENUM.CANCELLED]: 'Cancelled',
};

interface StatusBadgeProps {
  status: RunStatusENUM;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
        STATUS_STYLES[status],
        className,
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
