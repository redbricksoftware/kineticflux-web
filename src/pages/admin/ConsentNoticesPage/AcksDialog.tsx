import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConsentNotice } from '@kineticflux/shared-dto/consent/consentNotice.entity';
import {
  FormDialog,
  CancelButton,
  SecondaryButton,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  TablePagination,
} from '@/components/ui';
import { client } from '@/api/client';
import { useConsentNoticeAcks } from '@/api/admin-consent/useAdminConsentNotices';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';

const PAGE_SIZE = 25;

export interface AcksDialogProps {
  open: boolean;
  onClose: () => void;
  notice: ConsentNotice;
}

export function AcksDialog({ open, onClose, notice }: AcksDialogProps) {
  const { t } = useTranslation(['consent', 'admin', 'errors', 'common']);
  const pushAlert = useAlertStore((s) => s.push);
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const { data, isLoading, isError } = useConsentNoticeAcks(open ? notice.noticeId : null, page);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  async function handleExportCsv() {
    setExporting(true);
    try {
      // The Bearer access token lives in-memory on the axios client, not a
      // cookie — a plain `<a href="...">` would hit the endpoint unauth'd.
      // Fetch the CSV as a blob through the authenticated client instead and
      // trigger the download via a throwaway object URL.
      // Server has no pageSize cap (`take: pageSize` directly), so requesting
      // the full known total in one page exports the complete audit instead
      // of silently truncating to the server's default page-1-of-50.
      const res = await client.get<Blob>(
        `/admin/consent-notices/${notice.noticeId}/acknowledgements`,
        {
          params: { format: 'csv', page: 1, pageSize: Math.max(data?.total ?? PAGE_SIZE, 1) },
          responseType: 'blob',
        },
      );
      const url = URL.createObjectURL(res.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `consent-acks-${notice.key}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushAlert({ variant: 'error', title: messageFor(err, t) });
    } finally {
      setExporting(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('admin.acks.title', { title: notice.title })}
      size="xl"
      footer={
        <>
          <SecondaryButton type="button" onClick={() => void handleExportCsv()} disabled={exporting || isLoading}>
            {t('admin.acks.exportCsv')}
          </SecondaryButton>
          <CancelButton type="button" onClick={onClose}>
            {t('common:actions.close')}
          </CancelButton>
        </>
      }
    >
      <Table>
        <TableHead>
          <TableRow>
            <TableHeader>{t('admin.acks.column.ackedByUserId')}</TableHeader>
            <TableHeader>{t('admin.acks.column.userId')}</TableHeader>
            <TableHeader>{t('admin.acks.column.ackedByRole')}</TableHeader>
            <TableHeader>{t('admin.acks.column.version')}</TableHeader>
            <TableHeader>{t('admin.acks.column.createdAt')}</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {isError && (
            <TableRow>
              <TableCell colSpan={5}>{t('admin.acks.loadError')}</TableCell>
            </TableRow>
          )}
          {!isError && !isLoading && (data?.items.length ?? 0) === 0 && (
            <TableRow>
              <TableCell colSpan={5}>{t('admin.acks.empty')}</TableCell>
            </TableRow>
          )}
          {data?.items.map((ack) => (
            <TableRow key={ack.ackId}>
              <TableCell>{ack.ackedByUserId}</TableCell>
              <TableCell>{ack.userId ?? t('admin.acks.orgFallback')}</TableCell>
              <TableCell>{t('admin:orgRole.' + ack.ackedByRole)}</TableCell>
              <TableCell>{ack.noticeVersion}</TableCell>
              <TableCell>{new Date(ack.createdAt).toLocaleString()}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {totalPages > 1 && (
        <TablePagination page={page} totalPages={totalPages} onPageChange={setPage} className="mt-4" />
      )}
    </FormDialog>
  );
}
