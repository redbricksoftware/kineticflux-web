import { useTranslation } from 'react-i18next';
import type { Band } from '@/lib/fluxMargin';
import { StatusBadge } from '@/components/ui';
import { formatMicroCentsUsd } from './formatMicroCentsUsd';

const BAND_INTENT: Record<Band, 'success' | 'warning' | 'danger'> = {
  green: 'success',
  amber: 'warning',
  red: 'danger',
};

export type MarginColumnKey = 'input' | 'output' | 'cacheRead' | 'cacheWrite';

export interface MarginColumnProps {
  /** Stable, i18n-independent key for tests/data-attributes (display label is looked up from it). */
  columnKey: MarginColumnKey;
  costMicroCents: number;
  marginBps: number;
  band: Band;
}

/**
 * One column of the live 4-column margin readout (spec §7's "four-column
 * sanity pattern"): the $ cost of buying 1 credit's worth of this token type
 * at the currently-entered rate + the selected model's price, the margin
 * multiple, and the red/amber/green band `bandFor` computed it as.
 *
 * `data-band` carries the band for tests — color must never be the ONLY
 * signal (WEB-XUX rule), so the badge text is always rendered alongside it.
 */
export function MarginColumn({ columnKey, costMicroCents, marginBps, band }: MarginColumnProps) {
  const { t } = useTranslation('flux');
  const marginMultiple =
    marginBps === Number.MAX_SAFE_INTEGER ? '∞' : `${(marginBps / 10_000).toFixed(2)}×`;

  return (
    <div
      data-testid={`margin-column-${columnKey}`}
      data-band={band}
      className="flex flex-col gap-1 rounded-lg border border-zinc-950/10 p-3 dark:border-white/10"
    >
      <span className="text-xs font-medium text-muted-fg">{t(`pricing.margin.${columnKey}`)}</span>
      <span className="text-lg font-semibold tabular-nums">{formatMicroCentsUsd(costMicroCents)}</span>
      <span className="text-xs tabular-nums text-muted-fg">{marginMultiple}</span>
      <StatusBadge intent={BAND_INTENT[band]}>{t(`pricing.margin.band.${band}`)}</StatusBadge>
    </div>
  );
}
