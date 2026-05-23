import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useDailyUsageRollups } from '@/api/cost/useDailyUsageRollups';
import { useOrgBudgetConfigForOrg } from '@/api/budget';

interface Props { orgId: string; }

function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Returns the first and last instant of the current UTC calendar month. */
function currentMonthRange(): { from: string; to: string } {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { from: start.toISOString(), to: end.toISOString() };
}

export function CapProjectionHero({ orgId }: Props) {
  const { t } = useTranslation('settings');
  const { data: budget } = useOrgBudgetConfigForOrg(orgId);

  const { from, to } = useMemo(currentMonthRange, []);
  const { data: rollups } = useDailyUsageRollups(orgId, from, to, true);

  const summary = useMemo(() => {
    const now = new Date();
    const periodStart = new Date(from);
    const periodEnd = new Date(to);
    const totalDays = Math.max(1, Math.ceil((periodEnd.getTime() - periodStart.getTime()) / 86_400_000));
    const daysElapsed = Math.max(0, Math.ceil((now.getTime() - periodStart.getTime()) / 86_400_000));
    const items = rollups?.items ?? [];
    const spent = items.reduce((s, d) => s + Number(d.totalCostCents), 0);

    if (items.length === 0) return { kind: 'noUsage' as const };
    if (daysElapsed < 3) return { kind: 'tooEarly' as const, spent };

    const dailyRate = spent / daysElapsed;
    const projected = dailyRate * totalDays;

    // Use monthlyCutoffCents as the cap if configured.
    const capCentsRaw = budget?.monthlyCutoffCents ?? null;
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
  }, [rollups, from, to, budget]);

  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="text-sm font-medium text-muted-foreground">
        {t('usage.dashboard.projection.title')}
      </h2>
      {summary.kind === 'noUsage' && (
        <p className="mt-1 text-lg">{t('usage.dashboard.projection.subtitle.noUsage')}</p>
      )}
      {summary.kind === 'tooEarly' && (
        <p className="mt-1 text-lg">
          {t('usage.dashboard.projection.subtitle.tooEarly', { spent: formatUsd(summary.spent) })}
        </p>
      )}
      {summary.kind === 'noCap' && (
        <>
          <p className="mt-1 text-lg">
            {t('usage.dashboard.projection.subtitle.noCap', { spent: formatUsd(summary.spent) })}
          </p>
          <button type="button" className="mt-2 text-sm text-primary underline">
            {t('usage.dashboard.projection.setCapCta')}
          </button>
        </>
      )}
      {summary.kind === 'onTrack' && (
        <p className="mt-1 text-lg">
          {t('usage.dashboard.projection.subtitle.onTrack', {
            spent: formatUsd(summary.spent),
            cap: formatUsd(summary.capCents),
            pct: summary.pct,
          })}
        </p>
      )}
      {summary.kind === 'crosses' && (
        <p className="mt-1 text-lg">
          {t('usage.dashboard.projection.subtitle.crosses', {
            projected: formatUsd(summary.projected),
            cap: formatUsd(summary.capCents),
            pct: summary.pct,
            date: formatShortDate(summary.crossDate),
          })}
        </p>
      )}
    </section>
  );
}
