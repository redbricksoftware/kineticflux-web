import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { KpiValueDTO } from '@kineticflux/shared-dto/dashboard/dashboardKpis.dto';
import { cn } from '@/lib/utils';

interface Props {
  label: string;
  value: KpiValueDTO | undefined;
  format: (n: number) => string;
  invertDeltaColor?: boolean;
}

export function KpiCard({ label, value, format, invertDeltaColor = false }: Props) {
  const { t, i18n } = useTranslation('common');
  const locale = i18n.language || undefined;
  if (!value) {
    return (
      <div className="rounded-lg border border-border bg-card-bg p-4">
        <div className="mb-1 h-3 w-20 animate-pulse rounded bg-muted" />
        <div className="h-7 w-16 animate-pulse rounded bg-muted" />
      </div>
    );
  }

  const dirIcon = value.deltaDirection === 'UP' ? ArrowUp : value.deltaDirection === 'DOWN' ? ArrowDown : ArrowRight;
  const Icon = dirIcon;

  const goodIsDown = invertDeltaColor;
  const isGood = (goodIsDown && value.deltaDirection === 'DOWN') || (!goodIsDown && value.deltaDirection === 'UP');
  const isBad = (goodIsDown && value.deltaDirection === 'UP') || (!goodIsDown && value.deltaDirection === 'DOWN');

  const deltaCls = isGood ? 'text-green-600 dark:text-green-400' : isBad ? 'text-red-600 dark:text-red-400' : 'text-muted-fg';

  return (
    <div className="rounded-lg border border-border bg-card-bg p-4">
      <p className="mb-0.5 text-xs uppercase tracking-wide text-muted-fg">{label}</p>
      <p className="text-2xl font-semibold tabular-nums leading-none text-fg">{format(value.current)}</p>
      <div className={cn('mt-2 flex items-center gap-1 text-xs tabular-nums', deltaCls)}>
        <Icon size={12} />
        <span>
          {value.deltaPct == null
            ? '—'
            : `${value.deltaPct >= 0 ? '+' : ''}${new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value.deltaPct)}%`}
        </span>
        <span className="text-muted-fg">{t('dashboard.connectorStatus.vsPrev')}</span>
      </div>
    </div>
  );
}
