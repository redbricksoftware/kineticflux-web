import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useOrgBudgetConfigForOrg } from '@/api/budget';
import { formatUsdCents } from '@/lib/format/money';
import { computeSpendProjection, formatShortDate } from '@/lib/spendProjection';
import { Subheading, Text, LoadingState, ErrorState, SecondaryButton } from '@/components/ui';

interface Props { orgId: string; from: string; to: string; }

function formatCents(cents: number): string {
  return formatUsdCents(String(cents));
}

export function CapProjectionHero({ orgId, from, to }: Props) {
  const { t } = useTranslation('settings');
  const { data: budget } = useOrgBudgetConfigForOrg(orgId);

  const rollups = useDailyUsageRollups(orgId, from, to, true);

  // Always run useMemo before any conditional returns (Rules of Hooks).
  const summary = useMemo(() => {
    const items = rollups.data?.items ?? [];
    const spent = items.reduce((s, d) => s + Number(d.totalCostCents), 0);
    const capCentsRaw = budget?.monthlyCutoffCents ?? budget?.yearlyCutoffCents ?? null;
    const capCents = capCentsRaw != null ? Number(capCentsRaw) : null;

    return computeSpendProjection({
      spent,
      hasUsage: items.length > 0,
      cap: capCents,
      periodStart: new Date(from),
      periodEnd: new Date(to),
    });
  }, [rollups.data, from, to, budget]);

  if (rollups.isPending) {
    return (
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
        <Subheading className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
          {t('usage.dashboard.projection.title')}
        </Subheading>
        <LoadingState label={t('state.loading')} />
      </section>
    );
  }
  if (rollups.isError) {
    return (
      <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
        <Subheading className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
          {t('usage.dashboard.projection.title')}
        </Subheading>
        <ErrorState title={t('state.networkError')} action={<SecondaryButton type="button" onClick={() => void rollups.refetch()}>{t('state.retry')}</SecondaryButton>} />
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-4">
      <Subheading className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
        {t('usage.dashboard.projection.title')}
      </Subheading>
      {summary.kind === 'noUsage' && (
        <Text className="mt-1 text-lg">{t('usage.dashboard.projection.subtitle.noUsage')}</Text>
      )}
      {summary.kind === 'tooEarly' && (
        <Text className="mt-1 text-lg">
          {t('usage.dashboard.projection.subtitle.tooEarly', { spent: formatCents(summary.spent) })}
        </Text>
      )}
      {summary.kind === 'noCap' && (
        <Text className="mt-1 text-lg">
          {t('usage.dashboard.projection.subtitle.noCap', { spent: formatCents(summary.spent) })}
        </Text>
      )}
      {summary.kind === 'onTrack' && (
        <Text className="mt-1 text-lg">
          {t('usage.dashboard.projection.subtitle.onTrack', {
            spent: formatCents(summary.spent),
            cap: formatCents(summary.cap),
            pct: summary.pct,
          })}
        </Text>
      )}
      {summary.kind === 'crosses' && (
        <Text className="mt-1 text-lg">
          {t('usage.dashboard.projection.subtitle.crosses', {
            projected: formatCents(summary.projected),
            cap: formatCents(summary.cap),
            pct: summary.pct,
            date: formatShortDate(summary.crossDate),
          })}
        </Text>
      )}
    </section>
  );
}
