import { SegmentedRadio, SegmentedRadioGroup } from '@/components/ui/segmented-radio';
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
    <SegmentedRadioGroup
      value={value}
      onChange={onChange}
      aria-label={t('list.filter.timeRange')}
      className="inline-flex rounded-md border border-border bg-card-bg p-0.5"
    >
      {OPTION_KEYS.map((opt) => (
        <SegmentedRadio
          key={opt.value}
          value={opt.value}
          className={({ checked, focus }) =>
            cn(
              'cursor-pointer rounded px-3 py-1 text-xs font-medium transition-colors focus:outline-none',
              checked ? 'bg-primary text-primary-fg' : 'text-muted-fg hover:bg-muted hover:text-fg',
              focus && 'ring-2 ring-ring',
            )
          }
        >
          {t(opt.labelKey)}
        </SegmentedRadio>
      ))}
    </SegmentedRadioGroup>
  );
}
