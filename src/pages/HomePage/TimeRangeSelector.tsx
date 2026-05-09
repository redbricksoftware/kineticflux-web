import { TimeRangeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { cn } from '@/lib/utils';

const OPTIONS: ReadonlyArray<{ value: TimeRangeENUM; label: string }> = [
  { value: TimeRangeENUM.LAST_1H, label: 'Last 1h' },
  { value: TimeRangeENUM.LAST_24H, label: 'Last 24h' },
  { value: TimeRangeENUM.LAST_7D, label: 'Last 7d' },
  { value: TimeRangeENUM.LAST_30D, label: 'Last 30d' },
];

interface Props {
  value: TimeRangeENUM;
  onChange: (next: TimeRangeENUM) => void;
}

/**
 * Segmented-button time-range picker. Per spec §2 — applies to every
 * time-windowed widget (alerts intentionally ignores it; the alerts widget
 * is fixed at last 1h).
 */
export function TimeRangeSelector({ value, onChange }: Props) {
  return (
    <div role="radiogroup" aria-label="Time range" className="inline-flex rounded-md border border-border bg-card-bg p-0.5">
      {OPTIONS.map((opt) => {
        const active = value === opt.value;
        return (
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
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
