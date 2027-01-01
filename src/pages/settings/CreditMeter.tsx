import { useTranslation } from 'react-i18next';
import type { CreditVerdictDTO } from '@redbricksoftware/token-svc-sdk/types';
import { BillingModeENUM } from '@redbricksoftware/token-svc-sdk/types';
import { CreditBillingPeriodENUM } from '@redbricksoftware/token-svc-sdk/types';
import { useCreditBalance } from '@/api/credits/useCreditBalance';
import { useCreditPolicy } from '@/api/credits/useCreditPolicy';
import { computeSpendProjection, formatShortDate } from '@/lib/spendProjection';
import i18n from '@/i18n';
import { Section, Text, LoadingState, ErrorState, SecondaryButton, RefreshFailed } from '@/components/ui';

export interface CreditMeterProps {
  orgId: string;
}

/** Whole-credit bigint string -> locale-formatted integer. `Intl.NumberFormat`
 * accepts a BigInt argument directly (full precision, no Number round-trip).
 * Callers displaying an EXACT credit count (not a projection estimate) must
 * pass a value derived from `BigInt(data.xCredits)`, never `String(Number(...))`
 * — the latter silently loses precision above 2^53. */
function formatCredits(value: string, locale = i18n.language || 'en'): string {
  return new Intl.NumberFormat(locale).format(BigInt(value));
}

/** Locale-formatted integer for a value that is INHERENTLY an estimate (the
 * linear run-out projection), so float precision is acceptable. Formats the
 * number directly rather than via `BigInt(String(Math.round(n)))`: past 1e21
 * `String()` yields exponential notation, which `BigInt()` rejects outright and
 * would take the whole meter down with a SyntaxError. Never use this for a
 * figure the user reads as an exact credit count — that's `formatCredits`. */
function formatApproxCredits(value: number, locale = i18n.language || 'en'): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

/** Maps an org's billing period to the current period's [start, end) — used to
 * re-denominate `CapProjectionHero`'s spend-projection math to credits. */
function periodRangeFor(billingPeriod: CreditBillingPeriodENUM, now = new Date()): { start: Date; end: Date } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  if (billingPeriod === CreditBillingPeriodENUM.QUARTERLY) {
    const quarterStartMonth = Math.floor(m / 3) * 3;
    return {
      start: new Date(Date.UTC(y, quarterStartMonth, 1)),
      end: new Date(Date.UTC(y, quarterStartMonth + 3, 1)),
    };
  }
  if (billingPeriod === CreditBillingPeriodENUM.ANNUALLY) {
    return { start: new Date(Date.UTC(y, 0, 1)), end: new Date(Date.UTC(y + 1, 0, 1)) };
  }
  // MONTHLY (default)
  return { start: new Date(Date.UTC(y, m, 1)), end: new Date(Date.UTC(y, m + 1, 1)) };
}

/** The linear run-out model is float math, so the bigint strings are narrowed to
 * Number here. Only the DERIVED estimates on the result (`projected`, `pct`,
 * `crossDate`) may be rendered — the result's `spent`/`cap` are just these
 * inputs echoed back, and above 2^53 they come back off by one, so the render
 * re-derives those two from the DTO's bigint strings instead. */
function projectionFor(data: CreditVerdictDTO, billingPeriod: CreditBillingPeriodENUM) {
  const spent = Number(data.spentCredits);
  const cap = Number(data.effectiveLimitCredits);
  const { start, end } = periodRangeFor(billingPeriod);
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
  const query = useCreditBalance(orgId);
  const { data, isLoading, isError, refetch } = query;
  // Same ['org', orgId, 'credit-policy'] query key as CreditPolicyForm — when
  // both are mounted on the same settings page react-query dedupes this to a
  // single request, so reading the real billing period here costs nothing
  // extra over the old hardcoded-calendar-month assumption.
  const policy = useCreditPolicy(orgId);

  if (isLoading) {
    return (
      <Section title={t('credits.meter.title')}>
        <LoadingState label={t('state.loading')} />
      </Section>
    );
  }

  if (isError && !data) {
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
    const rawSpent = BigInt(data?.spentCredits ?? '0');
    const spentBig = rawSpent > 0n ? rawSpent : 0n;
    return (
      <Section title={t('credits.meter.title')}>
        <RefreshFailed query={query} />
        <Text>
          {spentBig > 0n
            ? t('credits.meter.notConfiguredUsed', { count: formatCredits(spentBig.toString()) })
            : t('credits.meter.notConfigured')}
        </Text>
      </Section>
    );
  }

  // Number() is used ONLY for the percentage ratio below — inherently
  // approximate, so the precision ceiling of a JS number is fine there. Any
  // EXACT credit count rendered to the user (remaining/over-allotment) is
  // derived straight from the DTO's bigint string via BigInt, never routed
  // through Number() first (which would silently round above 2^53).
  // Top-ups and rollover count too, as they do in "credits left" and in the limit.
  const granted = Number(data.grantedCredits);
  const spent = Number(data.spentCredits);
  const spentBig = BigInt(data.spentCredits);
  const remainingBig = BigInt(data.remainingCredits);
  const pct = granted > 0 ? Math.round((spent / granted) * 100) : spent > 0 ? 100 : 0;
  const barPct = Math.min(100, Math.max(0, pct));
  const isOver = remainingBig < 0n;
  // Beyond the credits but still running: overage, not a limit that was hit.
  const inOverage = isOver && data.canProceed;
  // Postpaid without a cap goes on past its credits (D30), so
  // `effectiveLimitCredits` is where overage begins. Only an org that never
  // paid (a trial) stops there; the verdict tells the two apart once it is over.
  const uncapped =
    data.billingMode === BillingModeENUM.POSTPAID && data.overageCapCredits === null && (!isOver || data.canProceed);

  // The billing period determines what "this period" even means for the
  // run-out projection. While the policy is loading, errored, or otherwise
  // unavailable we don't know the real period boundaries — asserting a
  // month-derived date in that state would be actively wrong for
  // QUARTERLY/ANNUALLY orgs, so we fall back to a date-free "spent so far"
  // line instead of guessing.
  // Nor do we know them while a switch of the billing period waits: the policy
  // then holds the new period, and this one still runs on the previous terms.
  const periodKnown =
    !policy.isLoading && !policy.isError && policy.data?.billingPeriod != null && !policy.data.termsEffectiveAt;
  const projection = periodKnown ? projectionFor(data, policy.data!.billingPeriod) : null;

  return (
    <Section title={t('credits.meter.title')}>
      <RefreshFailed query={query} />
      <div
        role="progressbar"
        aria-label={t('credits.meter.title')}
        aria-valuenow={barPct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700"
      >
        <div
          className={`h-full rounded-full ${inOverage ? 'bg-amber-500' : isOver ? 'bg-red-500' : 'bg-blue-500'}`}
          style={{ width: `${barPct}%` }}
        />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <Text className="text-lg font-medium">{t('credits.meter.pctUsed', { pct })}</Text>
        {inOverage ? (
          <Text className="text-amber-600 dark:text-amber-400">
            {t('credits.meter.overage', { count: formatCredits((-remainingBig).toString()) })}
          </Text>
        ) : isOver ? (
          <Text className="text-red-600 dark:text-red-400">
            {t('credits.meter.overAllotment', { count: formatCredits((-remainingBig).toString()) })}
          </Text>
        ) : (
          <Text>{t('credits.meter.creditsLeft', { count: formatCredits(remainingBig.toString()) })}</Text>
        )}
      </div>
      {uncapped && isOver ? (
        <Text className="mt-2 text-xs text-amber-600 dark:text-amber-400">
          {t('credits.meter.projection.overageUncapped')}
        </Text>
      ) : projection == null ? (
        spent > 0 && (
          <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            {t('credits.meter.projection.tooEarly', { spent: formatCredits(spentBig.toString()) })}
          </Text>
        )
      ) : (
        <>
          {projection.kind === 'noUsage' && (
            <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              {t('credits.meter.projection.noUsage')}
            </Text>
          )}
          {projection.kind === 'tooEarly' && (
            <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              {t('credits.meter.projection.tooEarly', { spent: formatCredits(spentBig.toString()) })}
            </Text>
          )}
          {projection.kind === 'onTrack' && (
            <Text className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              {t('credits.meter.projection.onTrack', {
                spent: formatCredits(spentBig.toString()),
                cap: formatCredits(data.effectiveLimitCredits),
                pct: projection.pct,
              })}
            </Text>
          )}
          {projection.kind === 'crosses' && (
            <Text className="mt-2 text-xs text-amber-600 dark:text-amber-400">
              {t(uncapped ? 'credits.meter.projection.overageStarts' : 'credits.meter.projection.crosses', {
                projected: formatApproxCredits(projection.projected),
                cap: formatCredits(data.effectiveLimitCredits),
                pct: projection.pct,
                date: formatShortDate(projection.crossDate),
              })}
            </Text>
          )}
        </>
      )}
    </Section>
  );
}
