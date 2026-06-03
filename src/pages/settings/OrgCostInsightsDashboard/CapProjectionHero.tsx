import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useOrgBudgetConfigForOrg } from '@/api/budget';
import { formatUsdCents } from '@/lib/format/money';
import { Subheading, Text, LoadingState, ErrorState, SecondaryButton } from '@/components/ui';

interface Props { orgId: string; from: string; to: string; }

function formatCents(cents: number): string {
  return formatUsdCents(String(cents));
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function CapProjectionHero({ orgId, from, to }: Props) {
  const { t } = useTranslation('settings');
  const { data: budget } = useOrgBudgetConfigForOrg(orgId);

  const rollups = useDailyUsageRollups(orgId, from, to, true);

  // Always run useMemo before any conditional returns (Rules of Hooks).
  const summary = useMemo(() => {
    const now = new Date();
    const periodStart = new Date(from);
    const periodEnd = new Date(to);
    const totalDays = Math.max(1, Math.ceil((periodEnd.getTime() - periodStart.getTime()) / 86_400_000));
    const daysElapsed = Math.max(0, Math.ceil((now.getTime() - periodStart.getTime()) / 86_400_000));
    const items = rollups.data?.items ?? [];
    const spent = items.reduce((s, d) => s + Number(d.totalCostCents), 0);

    if (items.length === 0) return { kind: 'noUsage' as const };
    if (daysElapsed < 3) return { kind: 'tooEarly' as const, spent };

    const dailyRate = spent / daysElapsed;
    const projected = dailyRate * totalDays;

    const capCentsRaw = budget?.monthlyCutoffCents ?? budget?.yearlyCutoffCents ?? null;
    const capCents = capCentsRaw != null ? Number(capCentsRaw) : null;

    if (capCents == null) return { kind: 'noCap' as const, spent };

    const crosses = projected > capCents;
    if (!crosses) {
      return {
        kind: 'onTrack' as const,
        spent,
        capCents,
        pct: Math.round((projected / capCents) * 100),
      };
    }

    // When does cumulative spend reach capCents? day = capCents / dailyRate from periodStart.
    const crossDay = Math.ceil(capCents / dailyRate);
    const crossDate = new Date(periodStart.getTime() + crossDay * 86_400_000);
    return {
      kind: 'crosses' as const,
      projected,
      capCents,
      pct: Math.round((projected / capCents) * 100),
      crossDate,
    };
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
            cap: formatCents(summary.capCents),
            pct: summary.pct,
          })}
        </Text>
      )}
      {summary.kind === 'crosses' && (
        <Text className="mt-1 text-lg">
          {t('usage.dashboard.projection.subtitle.crosses', {
            projected: formatCents(summary.projected),
            cap: formatCents(summary.capCents),
            pct: summary.pct,
            date: formatShortDate(summary.crossDate),
          })}
        </Text>
      )}
    </section>
  );
}
