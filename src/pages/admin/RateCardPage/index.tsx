import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { CreditRateCardItemDTO } from '@kineticflux/shared-dto/credit/creditRateCard.dto';
import { PageHeader, DataTable, type DataTableColumn, ErrorState } from '@/components/ui';
import { useCreditRateCard } from '@/api/flux/useFluxPricing';

/**
 * Client-facing, read-only Flux Credit rate card (spec §7's "client-facing
 * rate card" — public to any org member, no pricing authoring here): per
 * published tier/version, "1 Flux Credit = N input / M output / P cache-read
 * / Q cache-write tokens".
 */
export function RateCardPage() {
  const { t } = useTranslation('flux');
  const { orgId } = useParams<{ orgId: string }>();
  const { data, isLoading, isError } = useCreditRateCard(orgId);

  const columns: DataTableColumn<CreditRateCardItemDTO>[] = [
    { key: 'tierKey', label: t('rateCard.columns.tierKey'), render: (r) => <span>{t(`tierKey.${r.tierKey}`)}</span> },
    { key: 'provider', label: t('rateCard.columns.provider'), render: (r) => <span>{r.provider}</span> },
    { key: 'modelSlug', label: t('rateCard.columns.modelSlug'), render: (r) => <span className="font-mono text-xs">{r.modelSlug}</span> },
    { key: 'inPerCredit', label: t('rateCard.columns.inPerCredit'), render: (r) => <span className="tabular-nums">{r.inPerCredit.toLocaleString()}</span> },
    { key: 'outPerCredit', label: t('rateCard.columns.outPerCredit'), render: (r) => <span className="tabular-nums">{r.outPerCredit.toLocaleString()}</span> },
    { key: 'cacheReadPerCredit', label: t('rateCard.columns.cacheReadPerCredit'), render: (r) => <span className="tabular-nums">{r.cacheReadPerCredit.toLocaleString()}</span> },
    { key: 'cacheWritePerCredit', label: t('rateCard.columns.cacheWritePerCredit'), render: (r) => <span className="tabular-nums">{r.cacheWritePerCredit.toLocaleString()}</span> },
  ];

  return (
    <div className="space-y-6 p-6">
      <PageHeader title={t('rateCard.title')} description={t('rateCard.pageSubtitle')} />
      {isError ? (
        <ErrorState title={t('rateCard.couldNotLoad')} />
      ) : (
        <DataTable<CreditRateCardItemDTO>
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(r) => `${r.tierKey}-${r.version}`}
          isLoading={isLoading}
          emptyState={t('rateCard.empty')}
        />
      )}
    </div>
  );
}
