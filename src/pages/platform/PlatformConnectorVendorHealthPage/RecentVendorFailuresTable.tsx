import { useTranslation } from 'react-i18next';
import {
  AppLink,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
} from '@/components/ui';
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
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('recent.col.time')}</TableHeader>
                <TableHeader>{t('recent.col.org')}</TableHeader>
                <TableHeader>{t('recent.col.flow')}</TableHeader>
                <TableHeader>{t('recent.col.vendor')}</TableHeader>
                <TableHeader>{t('recent.col.component')}</TableHeader>
                <TableHeader>{t('recent.col.status')}</TableHeader>
                <TableHeader>{t('recent.col.error')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => {
                const canDrill = r.flowId && r.flowRunId;
                const errorLabel = r.errorCode ?? r.errorType ?? '—';
                return (
                  <TableRow key={r.flowRunVertexResultId}>
                    <TableCell className="tabular-nums text-zinc-500">
                      {canDrill ? (
                        <AppLink href={`/organizations/${r.organizationId}/runs/${r.flowRunId}/inspect`}>
                          {fmtTime(r.createdAt)}
                        </AppLink>
                      ) : (
                        fmtTime(r.createdAt)
                      )}
                    </TableCell>
                    <TableCell>
                      <AppLink href={`/admin/organizations/${r.organizationId}`}>
                        {r.organizationName ?? t('recent.deletedOrg')}
                      </AppLink>
                    </TableCell>
                    <TableCell>
                      {r.flowId && r.flowName ? (
                        <AppLink href={`/platform/flows/${r.organizationId}/${r.flowId}`}>
                          {r.flowName}
                        </AppLink>
                      ) : (
                        t('recent.deletedFlow')
                      )}
                    </TableCell>
                    <TableCell className="font-medium">{r.vendor}</TableCell>
                    <TableCell className="text-zinc-500">{r.componentId}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1 text-zinc-500">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
                        {t(`recent.status.${r.status}`)}
                      </span>
                    </TableCell>
                    <TableCell
                      className="text-zinc-500 truncate max-w-xs"
                      title={r.errorMessage ?? ''}
                    >
                      {errorLabel}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
