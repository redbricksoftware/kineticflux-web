import { useTranslation } from 'react-i18next';
import { Webhook } from 'lucide-react';
import type { VendorRowDTO } from '@/api/platform/platformWebhookDeliverability.types';

interface Props {
  vendors: VendorRowDTO[];
}

export function VendorBreakdownTable({ vendors }: Props) {
  const { t } = useTranslation('platform-webhook-deliverability');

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
              <th className="px-4 py-2 font-medium text-right">{t('vendors.col.accepted')}</th>
              <th className="px-4 py-2 font-medium text-right">{t('vendors.col.rejected')}</th>
              <th className="px-4 py-2 font-medium">{t('vendors.col.topRejectReason')}</th>
            </tr>
          </thead>
          <tbody>
            {vendors.map((v) => (
              <tr key={v.vendor} className="border-b border-border last:border-b-0">
                <td className="px-4 py-2">
                  <div className="flex items-center gap-2">
                    <Webhook size={14} className="text-muted-fg" />
                    <span className="font-medium">{v.vendor}</span>
                  </div>
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{v.total.toLocaleString()}</td>
                <td className="px-4 py-2 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                  {v.accepted.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-right tabular-nums text-red-600 dark:text-red-400">
                  {v.rejected.toLocaleString()}
                </td>
                <td className="px-4 py-2 text-muted-fg">
                  {v.topRejectReason ?? t('vendors.noReject')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
