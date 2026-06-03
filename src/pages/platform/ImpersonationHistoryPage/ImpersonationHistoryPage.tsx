// web/src/pages/platform/ImpersonationHistoryPage/ImpersonationHistoryPage.tsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useImpersonationHistory } from '@/api/platform/useImpersonationHistory';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { StartImpersonationForm } from './StartImpersonationForm';
import {
  PageHeader,
  LoadingState,
  ErrorState,
  EmptyState,
  PrimaryButton,
  SecondaryButton,
  AppLink,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
} from '@/components/ui';

export function ImpersonationHistoryPage() {
  const { t } = useTranslation('platform');
  const { data, fetchNextPage, hasNextPage, isFetching, isPending, isError, refetch } = useImpersonationHistory({});
  const { data: currentSession } = useImpersonationCurrent();
  const [startOpen, setStartOpen] = useState(false);

  const items = data?.pages.flatMap((p) => p.items) ?? [];
  const headerActions = (
    <PrimaryButton
      type="button"
      disabled={!!currentSession}
      onClick={() => setStartOpen(true)}
      title={currentSession ? t('impersonation.startForm.alreadyActive') : undefined}
    >
      {t('impersonation.startForm.openButton')}
    </PrimaryButton>
  );

  if (isPending) {
    return (
      <div>
        <PageHeader title={t('impersonation.history.title')} actions={headerActions} />
        <LoadingState label={t('common.loading')} />
        <StartImpersonationForm open={startOpen} onClose={() => setStartOpen(false)} />
      </div>
    );
  }

  if (isError) {
    return (
      <div>
        <PageHeader title={t('impersonation.history.title')} actions={headerActions} />
        <ErrorState
          title={t('common.error')}
          action={
            <SecondaryButton type="button" onClick={() => void refetch()}>
              {t('common.loadMore')}
            </SecondaryButton>
          }
        />
        <StartImpersonationForm open={startOpen} onClose={() => setStartOpen(false)} />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div>
        <PageHeader title={t('impersonation.history.title')} actions={headerActions} />
        <EmptyState title={t('impersonation.history.empty')} />
        <StartImpersonationForm open={startOpen} onClose={() => setStartOpen(false)} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title={t('impersonation.history.title')} actions={headerActions} />
      <div className="overflow-x-auto">
        <Table>
          <TableHead>
            <TableRow>
              <TableHeader>{t('impersonation.history.columns.started')}</TableHeader>
              <TableHeader>{t('impersonation.history.columns.ended')}</TableHeader>
              <TableHeader>{t('impersonation.history.columns.admin')}</TableHeader>
              <TableHeader>{t('impersonation.history.columns.targetUser')}</TableHeader>
              <TableHeader>{t('impersonation.history.columns.targetOrg')}</TableHeader>
              <TableHeader>{t('impersonation.history.columns.endReason')}</TableHeader>
              <TableHeader>{t('impersonation.history.columns.writes')}</TableHeader>
              <TableHeader>{t('impersonation.history.columns.reason')}</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {items.map((row) => (
              <TableRow key={row.session.id}>
                <TableCell className="whitespace-nowrap">{new Date(row.session.startedAt).toLocaleString()}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {row.session.endedAt ? new Date(row.session.endedAt).toLocaleString() : '—'}
                </TableCell>
                <TableCell>{row.admin.emailOrUserName}</TableCell>
                <TableCell>{row.targetUser.emailOrUserName}</TableCell>
                <TableCell>{row.targetOrg.name}</TableCell>
                <TableCell>{row.session.endReason ? t(`impersonation.history.endReason.${row.session.endReason}`) : '—'}</TableCell>
                <TableCell>{row.elevationCount}</TableCell>
                <TableCell className="max-w-[320px] truncate">
                  <AppLink href={`/platform/impersonate/sessions/${row.session.id}`}>
                    {row.session.reason}
                  </AppLink>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {hasNextPage && (
        <SecondaryButton
          type="button"
          onClick={() => fetchNextPage()}
          disabled={isFetching}
        >
          {t('impersonation.history.loadMore')}
        </SecondaryButton>
      )}
      <StartImpersonationForm open={startOpen} onClose={() => setStartOpen(false)} />
    </div>
  );
}
