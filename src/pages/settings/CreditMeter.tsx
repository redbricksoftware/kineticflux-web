import { useTranslation } from 'react-i18next';
import type { CreditVerdictDTO } from '@kineticflux/shared-dto/token-svc/creditCheck.dto';
import { useCreditBalance } from '@/api/credits/useCreditBalance';
import { computeSpendProjection, formatShortDate } from '@/lib/spendProjection';
import i18n from '@/i18n';
import { Section, Text, LoadingState, ErrorState, SecondaryButton } from '@/components/ui';

export interface CreditMeterProps {
  orgId: string;
}

/** Whole-credit bigint string -> locale-formatted integer. `Intl.NumberFormat`
 * accepts a BigInt argument directly (full precision, no Number round-trip). */
function formatCredits(value: string, locale = i18n.language || 'en'): string {
  return new Intl.NumberFormat(locale).format(BigInt(value));
}

function currentMonthRange(): { start: Date; end: Date } {
  const now = new Date();
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  };
}

function projectionFor(data: CreditVerdictDTO) {
  const spent = Number(data.spentCredits);
  const cap = Number(data.effectiveLimitCredits);
  const { start, end } = currentMonthRange();
  return computeSpendProjection({
    spent,
    hasUsage: spent > 0,
    cap,
    periodStart: start,
    periodEnd: end,
  });
}

export function CreditMeter({ orgId }: CreditMeterProps) {
  const { t } = useTranslation('settings');
  const { data, isLoading, isError, refetch } = useCreditBalance(orgId);

  if (isLoading) {
    return (
      <Section title={t('credits.meter.title')}>
        <LoadingState label={t('state.loading')} />
      </Section>
    );
  }

  if (isError) {
    return (
      <Section title={t('credits.meter.title')}>
        <ErrorState
          title={t('state.networkError')}
          action={
            <SecondaryButton type="button" onClick={() => void refetch()}>
              {t('state.retry')}
            </SecondaryButton>
          }
        />
      </Section>
    );
  }

  if (!data || !data.configured) {
    return (
      <Section title={t('credits.meter.title')}>
        <Text>{t('credits.meter.notConfigured')}</Text>
      </Section>
    );
  }

  const allotment = Number(data.allotmentCredits);
  const spent = Number(data.spentCredits);
  const remaining = Number(data.remainingCredits);
  const pct = allotment > 0 ? Math.round((spent / allotment) * 100) : 0;
  const barPct = Math.min(100, Math.max(0, pct));
  const isOver = remaining < 0;

  const projection = projectionFor(data);

  return (
    <Section title={t('credits.meter.title')}>
      <div
        role="progressbar"
        aria-label={t('credits.meter.title')}
        aria-valuenow={barPct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700"
      >
        <div
          className={isOver ? 'h-full rounded-full bg-red-500' : 'h-full rounded-full bg-blue-500'}
          style={{ width: `${barPct}%` }}
        />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <Text className="text-lg font-medium">{t('credits.meter.pctUsed', { pct })}</Text>
        {isOver ? (
          <Text className="text-red-600 dark:text-red-400">
            {t('credits.meter.overAllotment', { count: formatCredits(String(Math.abs(remaining))) })}
          </Text>
        ) : (
          <Text>{t('credits.meter.creditsLeft', { count: formatCredits(String(remaining)) })}</Text>
        )}
      </div>
      {projection.kind === 'noUsage' && (
        <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          {t('credits.meter.projection.noUsage')}
        </Text>
      )}
      {projection.kind === 'tooEarly' && (
        <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          {t('credits.meter.projection.tooEarly', { spent: formatCredits(String(Math.round(projection.spent))) })}
        </Text>
      )}
      {projection.kind === 'onTrack' && (
        <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          {t('credits.meter.projection.onTrack', {
            spent: formatCredits(String(Math.round(projection.spent))),
            cap: formatCredits(String(Math.round(projection.cap))),
            pct: projection.pct,
          })}
        </Text>
      )}
      {projection.kind === 'crosses' && (
        <Text className="mt-2 text-xs text-amber-600 dark:text-amber-400">
          {t('credits.meter.projection.crosses', {
            projected: formatCredits(String(Math.round(projection.projected))),
            cap: formatCredits(String(Math.round(projection.cap))),
            pct: projection.pct,
            date: formatShortDate(projection.crossDate),
          })}
        </Text>
      )}
    </Section>
  );
}
