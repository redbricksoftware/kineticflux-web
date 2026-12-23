import { useTranslation } from 'react-i18next';
import { TemplateReportStatusENUM } from '@kineticflux/shared-dto/enums/templateReport.enum';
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
  LoadingState,
  ErrorState,
  RefreshFailed,
} from '@/components/ui';
import {
  useCommunityTemplateReports,
  useResolveCommunityTemplateReport,
} from '@/api/adminCommunity/useCommunityReview';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';

export interface ReportsDialogTarget {
  templateId: string;
  name: string;
}

interface ReportsDialogProps {
  open: boolean;
  onClose: () => void;
  target: ReportsDialogTarget | null;
}

export function ReportsDialog({ open, onClose, target }: ReportsDialogProps) {
  const { t } = useTranslation(['admin', 'flows', 'common', 'errors']);
  const push = useAlertStore((s) => s.push);
  const templateId = open ? (target?.templateId ?? null) : null;
  const query = useCommunityTemplateReports(templateId);
  const { data, isLoading, isError } = query;
  const resolve = useResolveCommunityTemplateReport();

  const handleResolve = (reportId: string) => {
    resolve.mutate(reportId, {
      onError: (err) => push({ variant: 'error', title: messageFor(err, t) }),
    });
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('admin:communityReview.reportsTitle', { name: target?.name ?? '' })}
      size="xl"
      footer={
        <CancelButton type="button" onClick={onClose}>
          {t('common:actions.close')}
        </CancelButton>
      }
    >
      <RefreshFailed query={query} />
      {isLoading ? (
        <LoadingState label={t('common:status.loading')} />
      ) : isError && !data ? (
        <ErrorState title={t('admin:communityReview.reportsLoadError')} />
      ) : (data ?? []).length === 0 ? (
        <p className="p-4 text-center text-sm text-muted-fg">{t('admin:communityReview.reportsEmpty')}</p>
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeader>{t('admin:communityReview.reportsCol.reason')}</TableHeader>
              <TableHeader>{t('admin:communityReview.reportsCol.status')}</TableHeader>
              <TableHeader>{t('admin:communityReview.reportsCol.note')}</TableHeader>
              <TableHeader>{t('admin:communityReview.reportsCol.reportedAt')}</TableHeader>
              <TableHeader>{t('admin:communityReview.col.actions')}</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {(data ?? []).map((report) => (
              <TableRow key={report.reportId}>
                <TableCell>{t(`flows:templates.community.report.reason.${report.reason}`)}</TableCell>
                <TableCell>{t(`admin:communityReview.reportStatus.${report.status}`)}</TableCell>
                <TableCell className="max-w-[240px] truncate text-muted-fg">{report.note ?? '—'}</TableCell>
                <TableCell className="text-muted-fg">{new Date(report.createdAt).toLocaleDateString()}</TableCell>
                <TableCell>
                  {report.status === TemplateReportStatusENUM.OPEN && (
                    <SecondaryButton onClick={() => handleResolve(report.reportId)} disabled={resolve.isPending}>
                      {t('admin:communityReview.resolve')}
                    </SecondaryButton>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </FormDialog>
  );
}
