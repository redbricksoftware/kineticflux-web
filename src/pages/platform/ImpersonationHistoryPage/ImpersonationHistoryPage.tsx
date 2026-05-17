// web/src/pages/platform/ImpersonationHistoryPage/ImpersonationHistoryPage.tsx
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useImpersonationHistory } from '@/api/platform/useImpersonationHistory';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { StartImpersonationForm } from './StartImpersonationForm';

export function ImpersonationHistoryPage() {
  const { t } = useTranslation('platform');
  const { data, fetchNextPage, hasNextPage, isFetching } = useImpersonationHistory({});
  const { data: currentSession } = useImpersonationCurrent();
  const [startOpen, setStartOpen] = useState(false);

  const items = data?.pages.flatMap((p) => p.items) ?? [];
  const headerBar = (
    <div className="flex items-center justify-between mb-4">
      <h1 className="text-xl font-semibold">{t('impersonation.history.title')}</h1>
      <button
        className="px-3 py-1 bg-amber-600 text-white rounded disabled:bg-gray-300"
        disabled={!!currentSession}
        onClick={() => setStartOpen(true)}
        title={currentSession ? t('impersonation.startForm.alreadyActive') : undefined}
      >
        {t('impersonation.startForm.openButton')}
      </button>
    </div>
  );

  if (items.length === 0 && !isFetching) {
    return (
      <div className="p-6">
        {headerBar}
        <div className="text-gray-500">{t('impersonation.history.empty')}</div>
        <StartImpersonationForm open={startOpen} onClose={() => setStartOpen(false)} />
      </div>
    );
  }

  return (
    <div className="p-6">
      {headerBar}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-600 border-b">
            <th className="py-2">{t('impersonation.history.columns.started')}</th>
            <th>{t('impersonation.history.columns.ended')}</th>
            <th>{t('impersonation.history.columns.admin')}</th>
            <th>{t('impersonation.history.columns.targetUser')}</th>
            <th>{t('impersonation.history.columns.targetOrg')}</th>
            <th>{t('impersonation.history.columns.endReason')}</th>
            <th>{t('impersonation.history.columns.writes')}</th>
            <th>{t('impersonation.history.columns.reason')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => (
            <tr key={row.session.id} className="border-b last:border-0 align-top">
              <td className="py-2 whitespace-nowrap">{new Date(row.session.startedAt).toLocaleString()}</td>
              <td className="whitespace-nowrap">
                {row.session.endedAt ? new Date(row.session.endedAt).toLocaleString() : '—'}
              </td>
              <td>{row.admin.emailOrUserName}</td>
              <td>{row.targetUser.emailOrUserName}</td>
              <td>{row.targetOrg.name}</td>
              <td>{row.session.endReason ? t(`impersonation.history.endReason.${row.session.endReason}`) : '—'}</td>
              <td>{row.elevationCount}</td>
              <td className="max-w-[320px] truncate">
                <Link to={`/platform/impersonate/sessions/${row.session.id}`} className="text-blue-600 underline">
                  {row.session.reason}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {hasNextPage && (
        <button className="mt-4 px-3 py-1 border rounded" onClick={() => fetchNextPage()} disabled={isFetching}>
          {t('impersonation.history.loadMore')}
        </button>
      )}
      <StartImpersonationForm open={startOpen} onClose={() => setStartOpen(false)} />
    </div>
  );
}
