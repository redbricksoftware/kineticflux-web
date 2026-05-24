import { useTranslation } from 'react-i18next';
import { Activity } from 'lucide-react';
import type { ConnectorVendorRowDTO } from '@/api/platform/platformConnectorVendorHealth.types';

interface Props {
  vendors: ConnectorVendorRowDTO[];
}

function pct(rate: number): string {
  return `${(rate * 100).toFixed(2)}%`;
}

export function VendorBreakdownTable({ vendors }: Props) {
  const { t } = useTranslation('platform-connector-vendor-health');

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-medium text-fg">{t('vendors.heading')}</h3>
      </header>
      {vendors.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-fg">{t('vendors.empty')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-fg">
              <th className="px-4 py-2 font-medium">{t('vendors.col.vendor')}</th>
              <th className="px-4 py-2 font-medium text-right">{t('vendors.col.total')}</th>
              <th className="px-4 py-2 font-medium text-right">{t('vendors.col.succeeded')}</th>
              <th className="px-4 py-2 font-medium text-right">{t('vendors.col.failed')}</th>
              <th className="px-4 py-2 font-medium text-right">{t('vendors.col.failedHandled')}</th>
              <th className="px-4 py-2 font-medium text-right">{t('vendors.col.timedOut')}</th>
              <th className="px-4 py-2 font-medium text-right">{t('vendors.col.errorRate')}</th>
              <th className="px-4 py-2 font-medium">{t('vendors.col.topErrorCode')}</th>
            </tr>
          </thead>
          <tbody>
            {vendors.map((v) => (
              <tr key={v.vendor} className="border-b border-border last:border-b-0">
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <Activity size={14} className="text-muted-fg" />
                    <span className="font-medium">{v.vendor}</span>
                  </div>
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{v.total.toLocaleString()}</td>
                <td className="px-4 py-2 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                  {v.succeeded.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-red-600 dark:text-red-400">
                  {v.failed.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-amber-600 dark:text-amber-400">
                  {v.failedHandled.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-amber-600 dark:text-amber-400">
                  {v.timedOut.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{pct(v.errorRate)}</td>
                <td className="px-4 py-2 text-muted-fg">
                  {v.topErrorCode ?? t('vendors.noError')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
