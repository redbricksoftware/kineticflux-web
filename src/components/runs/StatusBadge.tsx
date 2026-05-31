import { useTranslation } from 'react-i18next';
import type { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { cn } from '@/lib/utils';
import { STATUS_STYLES, STATUS_KEY } from './statusLabels';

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
