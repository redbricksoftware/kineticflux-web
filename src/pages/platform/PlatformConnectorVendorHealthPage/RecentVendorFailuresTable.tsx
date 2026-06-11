import { useTranslation } from 'react-i18next';
import { AppLink } from '@/components/ui';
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
    <section className="rounded-lg border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900">
      <header className="border-b border-zinc-200 px-4 py-3 dark:border-white/10">
        <h3 className="text-sm font-medium">{t('recent.heading')}</h3>
      </header>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-zinc-500">{t('recent.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wider text-zinc-500 dark:border-white/10">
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
                    className="border-b border-zinc-200 last:border-b-0 hover:bg-zinc-50 dark:border-white/5 dark:hover:bg-zinc-800"
                  >
                    <td className="px-4 py-2 tabular-nums text-zinc-500">
                      {canDrill ? (
                        // web-32-F1: use the registered run-detail route
                        // /organizations/:orgId/runs/:flowRunId/inspect (routes.tsx:319)
                        <AppLink href={`/organizations/${r.organizationId}/runs/${r.flowRunId}/inspect`}>
                          {fmtTime(r.createdAt)}
                        </AppLink>
                      ) : (
                        fmtTime(r.createdAt)
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <AppLink href={`/admin/organizations/${r.organizationId}`}>
                        {r.organizationName ?? t('recent.deletedOrg')}
                      </AppLink>
                    </td>
                    <td className="px-4 py-2">
                      {r.flowId && r.flowName ? (
                        // web-32-F1: use the registered canvas route /flows/:id (routes.tsx:286)
                        <AppLink href={`/flows/${r.flowId}`}>
                          {r.flowName}
                        </AppLink>
                      ) : (
                        t('recent.deletedFlow')
                      )}
                    </td>
                    <td className="px-4 py-2 font-medium">{r.vendor}</td>
                    <td className="px-4 py-2 text-zinc-500">{r.componentId}</td>
                    <td className="px-4 py-2">
                      <span className="inline-flex items-center gap-1 text-zinc-500">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
                        {t(`recent.status.${r.status}`)}
                      </span>
                    </td>
                    <td
                      className="px-4 py-2 text-zinc-500 truncate max-w-xs"
                      title={r.errorMessage ?? ''}
                    >
                      {errorLabel}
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
