import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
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
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-medium text-fg">{t('outbound.heading')}</h3>
      </header>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-fg">{t('outbound.empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-fg">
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
                  className="border-b border-border last:border-b-0 hover:bg-muted"
                >
                  <td className="px-4 py-2 tabular-nums text-muted-fg">
                    {canDrill ? (
                      <Link
                        to={`/organizations/${r.organizationId}/flows/${r.flowId}/runs/${r.flowRunId}`}
                        className="text-link hover:underline"
                      >
                        {fmtTime(r.receivedAt)}
                      </Link>
                    ) : (
                      fmtTime(r.receivedAt)
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <Link
                      to={`/platform/organizations/${r.organizationId}`}
                      className="text-link hover:underline"
                    >
                      {r.organizationName ?? t('outbound.deletedOrg')}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{r.flowName ?? t('outbound.deletedFlow')}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{r.status}</td>
                  <td className="px-4 py-2 text-muted-fg">{r.result}</td>
                  <td className="px-4 py-2 text-muted-fg truncate max-w-xs" title={r.errorMessage ?? ''}>
                    {r.errorMessage ?? '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
