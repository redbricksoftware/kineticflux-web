import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RecentFailureRowDTO } from '@/api/platform/platformQueueHealth.types';

export function RecentFailuresStrip({ failures }: { failures: RecentFailureRowDTO[] }) {
  const { t } = useTranslation('platform-queue-health');
  return (
    <section>
      <header className="mb-2 flex items-baseline justify-between">
        <h2 className="text-base font-semibold">{t('failures.heading')}</h2>
        <Link className="text-xs text-link hover:underline" to="/platform/runs/failed">
          {t('failures.viewAll')}
        </Link>
      </header>
      {failures.length === 0 ? (
        <div className="text-sm text-muted-fg">{t('failures.empty')}</div>
      ) : (
        <ul className="space-y-1 text-sm">
          {failures.map((f) => (
            <li key={f.flowRunId} className="flex gap-3">
              <span className="text-muted-fg">{new Date(f.failedAt).toLocaleTimeString()}</span>
              <span className="text-muted-fg">{f.orgName}</span>
              <Link to={`/platform/runs/${f.flowRunId}`} className="text-link hover:underline">
                {f.flowName}
              </Link>
              {f.errorClass && <span className="text-red-700">{f.errorClass}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
