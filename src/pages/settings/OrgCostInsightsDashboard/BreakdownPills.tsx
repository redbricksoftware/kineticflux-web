import { useTranslation } from 'react-i18next';
import type { BreakdownByAlias } from '@/api/cost';

interface Props {
  active: BreakdownByAlias;
  onChange: (next: BreakdownByAlias) => void;
}

export function BreakdownPills({ active, onChange }: Props) {
  const { t } = useTranslation('settings');
  const options: ReadonlyArray<{ key: BreakdownByAlias; label: string }> = [
    { key: 'vendor', label: t('usage.dashboard.chart.legendVendor') },
    { key: 'model', label: t('usage.dashboard.chart.legendModel') },
    { key: 'flow', label: t('usage.dashboard.chart.legendFlow') },
  ];
  return (
    <div className="mt-2 flex gap-2">
      {options.map((o) => (
        // eslint-disable-next-line no-restricted-syntax -- aria-pressed segmented toggle group; no Catalyst intent equivalent
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          aria-pressed={o.key === active}
          className={
            o.key === active
              ? 'rounded-full bg-primary px-3 py-1 text-xs text-primary-foreground'
              : 'rounded-full border px-3 py-1 text-xs text-muted-foreground hover:bg-muted'
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
