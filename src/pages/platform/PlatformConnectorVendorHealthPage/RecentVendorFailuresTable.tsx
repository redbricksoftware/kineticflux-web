import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { VendorFailureRowDTO } from '@/api/platform/platformConnectorVendorHealth.types';

interface Props {
  rows: VendorFailureRowDTO[];
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleString();
}

export function RecentVendorFailuresTable({ rows }: Props) {
  const { t } = useTranslation('platform-connector-vendor-health');

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-medium text-fg">{t('recent.heading')}</h3>
      </header>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-fg">{t('recent.empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-fg">
              <th className="px-4 py-2 font-medium">{t('recent.col.time')}</th>
              <th className="px-4 py-2 font-medium">{t('recent.col.org')}</th>
              <th className="px-4 py-2 font-medium">{t('recent.col.flow')}</th>
              <th className="px-4 py-2 font-medium">{t('recent.col.vendor')}</th>
              <th className="px-4 py-2 font-medium">{t('recent.col.component')}</th>
              <th className="px-4 py-2 font-medium">{t('recent.col.status')}</th>
              <th className="px-4 py-2 font-medium">{t('recent.col.error')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const canDrill = r.flowId && r.flowRunId;
              const errorLabel = r.errorCode ?? r.errorType ?? '—';
              return (
                <tr
                  key={r.flowRunVertexResultId}
                  className="border-b border-border last:border-b-0 hover:bg-muted"
                >
                  <td className="px-4 py-2 tabular-nums text-muted-fg">
                    {canDrill ? (
                      <Link
                        to={`/organizations/${r.organizationId}/flows/${r.flowId}/runs/${r.flowRunId}`}
                        className="text-link hover:underline"
                      >
                        {fmtTime(r.createdAt)}
                      </Link>
                    ) : (
                      fmtTime(r.createdAt)
                    )}
                  </td>
                  <td className="px-4 py-2">
                    <Link
                      to={`/platform/organizations/${r.organizationId}`}
                      className="text-link hover:underline"
                    >
                      {r.organizationName ?? t('recent.deletedOrg')}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    {r.flowId && r.flowName ? (
                      <Link
                        to={`/organizations/${r.organizationId}/flows/${r.flowId}`}
                        className="text-link hover:underline"
                      >
                        {r.flowName}
                      </Link>
                    ) : (
                      t('recent.deletedFlow')
                    )}
                  </td>
                  <td className="px-4 py-2 font-medium">{r.vendor}</td>
                  <td className="px-4 py-2 text-muted-fg">{r.componentId}</td>
                  <td className="px-4 py-2 text-muted-fg">{r.status}</td>
                  <td
                    className="px-4 py-2 text-muted-fg truncate max-w-xs"
                    title={r.errorMessage ?? ''}
                  >
                    {errorLabel}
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
