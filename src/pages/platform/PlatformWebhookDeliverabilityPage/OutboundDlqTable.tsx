import { useTranslation } from 'react-i18next';
import { AppLink } from '@/components/ui';
import type { OutboundDlqRowDTO } from '@/api/platform/platformWebhookDeliverability.types';

interface Props {
  rows: OutboundDlqRowDTO[];
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleString();
}

export function OutboundDlqTable({ rows }: Props) {
  const { t } = useTranslation('platform-webhook-deliverability');

  return (
    <section className="rounded-lg border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900">
      <header className="border-b border-zinc-200 px-4 py-3 dark:border-white/10">
        <h3 className="text-sm font-medium">{t('outbound.heading')}</h3>
      </header>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-zinc-500">{t('outbound.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wider text-zinc-500 dark:border-white/10">
                <th className="px-4 py-2 font-medium">{t('outbound.col.time')}</th>
                <th className="px-4 py-2 font-medium">{t('outbound.col.org')}</th>
                <th className="px-4 py-2 font-medium">{t('outbound.col.flow')}</th>
                <th className="px-4 py-2 font-medium text-right">{t('outbound.col.status')}</th>
                <th className="px-4 py-2 font-medium">{t('outbound.col.result')}</th>
                <th className="px-4 py-2 font-medium">{t('outbound.col.error')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const canDrill = r.flowId && r.flowRunId;
                return (
                  <tr
                    key={r.webhookDeliveryId}
                    className="border-b border-zinc-200 last:border-b-0 hover:bg-zinc-50 dark:border-white/5 dark:hover:bg-zinc-800"
                  >
                    <td className="px-4 py-2 tabular-nums text-zinc-500">
                      {canDrill ? (
                        <AppLink href={`/organizations/${r.organizationId}/flows/${r.flowId}/runs/${r.flowRunId}`}>
                          {fmtTime(r.receivedAt)}
                        </AppLink>
                      ) : (
                        fmtTime(r.receivedAt)
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <AppLink href={`/platform/organizations/${r.organizationId}`}>
                        {r.organizationName ?? t('outbound.deletedOrg')}
                      </AppLink>
                    </td>
                    <td className="px-4 py-2">{r.flowName ?? t('outbound.deletedFlow')}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
                        {t('outbound.httpStatus', { code: r.status })}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-zinc-500">
                      {r.result ? t(`outbound.result.${r.result}`) : '—'}
                    </td>
                    <td className="px-4 py-2 text-zinc-500 truncate max-w-xs" title={r.errorMessage ?? ''}>
                      {r.errorMessage ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
