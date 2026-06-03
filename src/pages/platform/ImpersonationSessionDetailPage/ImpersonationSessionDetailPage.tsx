// web/src/pages/platform/ImpersonationSessionDetailPage/ImpersonationSessionDetailPage.tsx
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { useImpersonationSession } from '@/api/platform/useImpersonationSession';
import type { ImpersonationSessionDTO } from '@kineticflux/shared-dto/platform/impersonationSession.dto';
import {
  PageHeader,
  LoadingState,
  ErrorState,
  SecondaryButton,
  AppLink,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  Text,
} from '@/components/ui';

export function ImpersonationSessionDetailPage() {
  const { t } = useTranslation('platform');
  const { id } = useParams<{ id: string }>();
  const { data, isPending, isError, refetch } = useImpersonationSession(id);

  if (isPending) return <LoadingState label={t('common.loading')} />;

  if (isError || !data) {
    return (
      <ErrorState
        title={t('common.error')}
        action={
          <SecondaryButton type="button" onClick={() => void refetch()}>
            {t('common.loadMore')}
          </SecondaryButton>
        }
      />
    );
  }

  const sess = data.session as ImpersonationSessionDTO;

  return (
    <div className="space-y-6">
      <PageHeader title={t('impersonation.detail.title')} />

      <div className="space-y-1 text-sm">
        <Text>
          {t('impersonation.detail.sessionId')}{' '}
          <span className="font-mono">{sess.id}</span>
        </Text>
        <Text>
          {t('impersonation.detail.reason')}{' '}
          <span className="italic">{sess.reason}</span>
        </Text>
        <Text>
          {t('impersonation.detail.started')}{' '}
          {new Date(sess.startedAt).toLocaleString()}
        </Text>
        <Text>
          {t('impersonation.detail.ended')}{' '}
          {sess.endedAt ? new Date(sess.endedAt).toLocaleString() : '—'}
        </Text>
        <Text>
          {t('impersonation.detail.endReason')}{' '}
          {sess.endReason ? t(`impersonation.history.endReason.${sess.endReason}`) : '—'}
        </Text>
        <div className="mt-2">
          <AppLink href={`/platform/audit?impersonationSessionId=${sess.id}`}>
            {t('impersonation.detail.openAuditLog')}
          </AppLink>
        </div>
      </div>

      <section>
        <h2 className="text-lg font-medium mb-2">{t('impersonation.detail.elevationsTitle')}</h2>
        <div className="overflow-x-auto">
          <Table>
            <TableHead>
              <TableRow>
                <TableHeader>{t('impersonation.detail.elevations.col.when')}</TableHeader>
                <TableHeader>{t('impersonation.detail.elevations.col.method')}</TableHeader>
                <TableHeader>{t('impersonation.detail.elevations.col.route')}</TableHeader>
                <TableHeader>{t('impersonation.detail.elevations.col.reason')}</TableHeader>
                <TableHeader>{t('impersonation.detail.elevations.col.outcome')}</TableHeader>
              </TableRow>
            </TableHead>
            <TableBody>
              {data.elevations.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="whitespace-nowrap">{new Date(e.requestedAt).toLocaleString()}</TableCell>
                  <TableCell className="font-mono">{e.method}</TableCell>
                  <TableCell className="font-mono">{e.route}</TableCell>
                  <TableCell className="max-w-[320px] truncate">{e.reason}</TableCell>
                  <TableCell>{t(`impersonation.detail.elevations.outcome.${e.outcome}`)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
