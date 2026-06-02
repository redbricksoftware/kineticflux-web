import { AppLink } from '@/components/ui';
import { useTranslation } from 'react-i18next';
import type { RecentFailureRowDTO } from '@/api/platform/platformQueueHealth.types';

export function RecentFailuresStrip({ failures }: { failures: RecentFailureRowDTO[] }) {
  const { t } = useTranslation('platform-queue-health');
  return (
    <section>
      <header className="mb-2 flex items-baseline justify-between">
        <h2 className="text-base font-semibold">{t('failures.heading')}</h2>
        <AppLink href="/platform/runs/failed">
          {t('failures.viewAll')}
        </AppLink>
      </header>
      {failures.length === 0 ? (
        <div className="text-sm text-zinc-500">{t('failures.empty')}</div>
      ) : (
        <ul className="space-y-1 text-sm">
          {failures.map((f) => (
            <li key={f.flowRunId} className="flex gap-3">
              <span className="text-zinc-500">{new Date(f.failedAt).toLocaleTimeString()}</span>
              <span className="text-zinc-500">{f.orgName}</span>
              <AppLink href={`/platform/runs/${f.flowRunId}`}>
                {f.flowName}
              </AppLink>
              {f.errorClass && <span className="text-red-700 dark:text-red-400">{f.errorClass}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
