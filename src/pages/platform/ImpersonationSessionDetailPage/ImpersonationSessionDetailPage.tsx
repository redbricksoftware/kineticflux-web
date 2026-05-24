// web/src/pages/platform/ImpersonationSessionDetailPage/ImpersonationSessionDetailPage.tsx
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { useImpersonationSession } from '@/api/platform/useImpersonationSession';

export function ImpersonationSessionDetailPage() {
  const { t } = useTranslation('platform');
  const { id } = useParams<{ id: string }>();
  const { data, isLoading } = useImpersonationSession(id);

  if (isLoading || !data) return <div className="p-6">…</div>;

  const sess = data.session as { id: string; startedAt: string; endedAt: string | null; endReason: string | null; reason: string };

  return (
    <div className="p-6">
      <h1 className="text-xl font-semibold mb-2">{t('impersonation.detail.title')}</h1>
      <div className="text-sm text-gray-700 mb-4">
        <div>{t('impersonation.detail.sessionId')} <span className="font-mono">{sess.id}</span></div>
        <div>{t('impersonation.detail.reason')} <span className="italic">{sess.reason}</span></div>
        <div>{t('impersonation.detail.started')} {new Date(sess.startedAt).toLocaleString()}</div>
        <div>{t('impersonation.detail.ended')} {sess.endedAt ? new Date(sess.endedAt).toLocaleString() : '—'}</div>
        <div>{t('impersonation.detail.endReason')} {sess.endReason ?? '—'}</div>
        <Link className="text-blue-600 underline mt-2 inline-block" to={`/platform/audit?impersonationSessionId=${sess.id}`}>
          {t('impersonation.detail.openAuditLog')}
        </Link>
      </div>

      <h2 className="text-lg font-medium mb-2">{t('impersonation.detail.elevationsTitle')}</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-600 border-b">
            <th className="py-2">{t('impersonation.detail.elevations.col.when')}</th>
            <th>{t('impersonation.detail.elevations.col.method')}</th>
            <th>{t('impersonation.detail.elevations.col.route')}</th>
            <th>{t('impersonation.detail.elevations.col.reason')}</th>
            <th>{t('impersonation.detail.elevations.col.outcome')}</th>
          </tr>
        </thead>
        <tbody>
          {data.elevations.map((e) => (
            <tr key={e.id} className="border-b last:border-0 align-top">
              <td className="py-2 whitespace-nowrap">{new Date(e.requestedAt).toLocaleString()}</td>
              <td className="font-mono">{e.method}</td>
              <td className="font-mono">{e.route}</td>
              <td className="max-w-[320px] truncate">{e.reason}</td>
              <td>{e.outcome}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
