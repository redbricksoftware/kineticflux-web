import { useTranslation } from 'react-i18next';
import { Activity } from 'lucide-react';
import {
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
} from '@/components/ui';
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
        <Table>
          <TableHead>
            <TableRow>
              <TableHeader>{t('vendors.col.vendor')}</TableHeader>
              <TableHeader className="text-right">{t('vendors.col.total')}</TableHeader>
              <TableHeader className="text-right">{t('vendors.col.succeeded')}</TableHeader>
              <TableHeader className="text-right">{t('vendors.col.failed')}</TableHeader>
              <TableHeader className="text-right">{t('vendors.col.failedHandled')}</TableHeader>
              <TableHeader className="text-right">{t('vendors.col.timedOut')}</TableHeader>
              <TableHeader className="text-right">{t('vendors.col.errorRate')}</TableHeader>
              <TableHeader>{t('vendors.col.topErrorCode')}</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {vendors.map((v) => (
              <TableRow key={v.vendor}>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Activity size={14} className="text-muted-fg" />
                    <span className="font-medium">{v.vendor}</span>
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{v.total.toLocaleString()}</TableCell>
                <TableCell className="text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                  {v.succeeded.toLocaleString()}
                </TableCell>
                <TableCell className="text-right tabular-nums text-red-600 dark:text-red-400">
                  {v.failed.toLocaleString()}
                </TableCell>
                <TableCell className="text-right tabular-nums text-amber-600 dark:text-amber-400">
                  {v.failedHandled.toLocaleString()}
                </TableCell>
                <TableCell className="text-right tabular-nums text-amber-600 dark:text-amber-400">
                  {v.timedOut.toLocaleString()}
                </TableCell>
                <TableCell className="text-right tabular-nums">{pct(v.errorRate)}</TableCell>
                <TableCell className="text-muted-fg">
                  {v.topErrorCode ?? t('vendors.noError')}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
