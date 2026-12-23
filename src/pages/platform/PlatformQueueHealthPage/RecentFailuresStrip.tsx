import type { ReactNode } from 'react';
import { AppLink } from '@/components/ui';
import { useTranslation } from 'react-i18next';
import type { RecentFailureRowDTO } from '@/api/platform/platformQueueHealth.types';

/** `unread` takes the place of the list when the failures could not be read. */
export function RecentFailuresStrip({ failures, unread }: { failures: RecentFailureRowDTO[]; unread?: ReactNode }) {
  const { t } = useTranslation('platform-queue-health');
  return (
    <section>
      <header className="mb-2 flex items-baseline justify-between">
        <h2 className="text-base font-semibold">{t('failures.heading')}</h2>
        <AppLink href="/platform/runs/failed">
          {t('failures.viewAll')}
        </AppLink>
      </header>
      {unread ?? (failures.length === 0 ? (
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
      ))}
    </section>
  );
}
