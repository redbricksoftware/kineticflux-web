import { useTranslation } from 'react-i18next';
import { TimeRangeENUM } from '@kineticflux/shared-dto/enums/index';
import { cn } from '@/lib/utils';

const OPTION_KEYS: ReadonlyArray<{ value: TimeRangeENUM; labelKey: string }> = [
  { value: TimeRangeENUM.LAST_1H, labelKey: 'timeRange.last1h' },
  { value: TimeRangeENUM.LAST_24H, labelKey: 'timeRange.last24h' },
  { value: TimeRangeENUM.LAST_7D, labelKey: 'timeRange.last7d' },
  { value: TimeRangeENUM.LAST_30D, labelKey: 'timeRange.last30d' },
];

interface Props {
  value: TimeRangeENUM;
  onChange: (next: TimeRangeENUM) => void;
}

export function TimeRangeSelector({ value, onChange }: Props) {
  const { t } = useTranslation('runs');
  return (
    <div role="radiogroup" aria-label={t('list.filter.timeRange')} className="inline-flex rounded-md border border-border bg-card-bg p-0.5">
      {OPTION_KEYS.map((opt) => {
        const active = value === opt.value;
        return (
          // eslint-disable-next-line no-restricted-syntax -- aria-pressed/role="radio" segmented control; no intent-button covers a styled radio-group pill
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'rounded px-3 py-1 text-xs font-medium transition-colors',
              active ? 'bg-primary text-primary-fg' : 'text-muted-fg hover:bg-muted hover:text-fg',
            )}
          >
            {t(opt.labelKey)}
          </button>
        );
      })}
    </div>
  );
}
