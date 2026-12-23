import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader, DataTable, type DataTableColumn, Field, Label, Select, Input, LoadFailed, RefreshFailed } from '@/components/ui';
import { UsdTotal } from '@/components/common/UsdTotal';
import { useReconciliation, type CreditReconciliationRowDTO, type ReconciliationParams } from '@/api/flux/useFluxPricing';
import { formatUsdCents } from '@/lib/format/money';

type GroupBy = NonNullable<ReconciliationParams['groupBy']>;
const GROUP_BY_OPTIONS: GroupBy[] = ['tier', 'org', 'period'];

/** `creditsMicro` is micro-credits (1e6 = 1 credit — see fluxMargin.ts's unit
 * doc comment). BigInt math keeps large aggregate totals exact. */
function formatCreditsMicro(creditsMicro: string): string {
  const n = BigInt(creditsMicro);
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / 1_000_000n;
  const hundredths = ((abs % 1_000_000n) * 100n) / 1_000_000n;
  return `${neg ? '-' : ''}${whole.toString()}.${hundredths.toString().padStart(2, '0')}`;
}

/** `revenueMicroCents` is micro-cents (1e6 micro-cents = 1 cent); convert to
 * cents (BigInt, no precision loss) before handing to the shared cents formatter. */
function formatRevenueMicroCents(revenueMicroCents: string): string {
  return formatUsdCents((BigInt(revenueMicroCents) / 1_000_000n).toString());
}

/** With costs that are not known the margin is that at the most, and without a known one there is none. */
function formatMargin({ realizedMarginBps, costCents, unknownCostEventCount = 0 }: CreditReconciliationRowDTO): string {
  if (unknownCostEventCount > 0 && costCents === '0') return '—';
  return `${unknownCostEventCount > 0 ? '≤ ' : ''}${(realizedMarginBps / 10_000).toFixed(2)}×`;
}

/** token-svc takes `to` as the moment (UTC) before which it counts. The day that is picked is to be included. */
function startOfNextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * PLATFORM_ADMIN realized-margin reconciliation dashboard (spec §6): revenue
 * (credits actually charged, valued at the peg) vs. actual provider cost, per
 * grouping key. Read-only — proves the target margin holds as models swap.
 */
export function FluxReconDashboard() {
  const { t } = useTranslation('flux');
  const [groupBy, setGroupBy] = useState<GroupBy>('tier');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const query = useReconciliation({
    groupBy,
    from: from || undefined,
    to: to ? startOfNextDay(to) : undefined,
  });
  const { data, isLoading, isError } = query;

  const columns: DataTableColumn<CreditReconciliationRowDTO>[] = [
    { key: 'key', label: t('recon.columns.key'), render: (r) => <span className="font-mono text-xs">{r.key}</span> },
    { key: 'credits', label: t('recon.columns.credits'), render: (r) => <span className="tabular-nums">{formatCreditsMicro(r.creditsMicro)}</span> },
    { key: 'cost', label: t('recon.columns.cost'), render: (r) => <span className="tabular-nums"><UsdTotal cents={r.costCents} unknownEvents={r.unknownCostEventCount} /></span> },
    { key: 'revenue', label: t('recon.columns.revenue'), render: (r) => <span className="tabular-nums">{formatRevenueMicroCents(r.revenueMicroCents)}</span> },
    { key: 'margin', label: t('recon.columns.margin'), render: (r) => <span className="tabular-nums">{formatMargin(r)}</span> },
  ];

  return (
    <div className="space-y-6 p-6">
      <PageHeader title={t('recon.title')} description={t('recon.pageSubtitle')} />

      <div role="search" className="flex flex-wrap items-end gap-4">
        <Field>
          <Label htmlFor="recon-groupBy">{t('recon.groupBy')}</Label>
          <Select id="recon-groupBy" value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
            {GROUP_BY_OPTIONS.map((g) => (
              <option key={g} value={g}>
                {t(`recon.groupByOption.${g}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field>
          <Label htmlFor="recon-from">{t('recon.from')}</Label>
          <Input id="recon-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field>
          <Label htmlFor="recon-to">{t('recon.to')}</Label>
          <Input id="recon-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
      </div>

      <RefreshFailed query={query} />
      {isError && !data ? (
        <LoadFailed query={query} title={t('recon.couldNotLoad')} />
      ) : (
        <DataTable<CreditReconciliationRowDTO>
          columns={columns}
          rows={data ?? []}
          rowKey={(r) => r.key}
          isLoading={isLoading}
          emptyState={t('recon.empty')}
        />
      )}
    </div>
  );
}
