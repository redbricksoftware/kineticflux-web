// web/src/pages/platform/ImpersonationHistoryPage/ImpersonationHistoryPage.tsx
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useImpersonationHistory } from '@/api/platform/useImpersonationHistory';

export function ImpersonationHistoryPage() {
  const { t } = useTranslation('platform');
  const { data, fetchNextPage, hasNextPage, isFetching } = useImpersonationHistory({});

  const items = data?.pages.flatMap((p) => p.items) ?? [];
  if (items.length === 0 && !isFetching) {
    return <div className="p-6 text-gray-500">{t('impersonation.history.empty')}</div>;
  }

  return (
    <div className="p-6">
      <h1 className="text-xl font-semibold mb-4">{t('impersonation.history.title')}</h1>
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
              <td className="whitespace-nowrap">{row.session.endedAt ? new Date(row.session.endedAt).toLocaleString() : '—'}</td>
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
    </div>
  );
}
