import { useTranslation } from 'react-i18next';
import type { HealthEntitySnapshotDTO } from '@/api/platform/platformHealth.types';

export function EntityGrid({ entities }: { entities: HealthEntitySnapshotDTO[] }) {
  const { t } = useTranslation('platform');
  const services = entities.filter((e) => e.kind === 'service');
  const stores = entities.filter((e) => e.kind === 'store');
  return (
    <div className="space-y-6">
      <Section title={t('health.services')} entities={services} />
      <Section title={t('health.stores')} entities={stores} />
    </div>
  );
}

function Section({ title, entities }: { title: string; entities: HealthEntitySnapshotDTO[] }) {
  return (
    <div>
      <h2 className="mb-2 text-sm font-semibold uppercase text-muted-fg">{title}</h2>
      <ul className="divide-y rounded border">
        {entities.map((e) => (
          <EntityRow key={e.id} e={e} />
        ))}
      </ul>
    </div>
  );
}

function EntityRow({ e }: { e: HealthEntitySnapshotDTO }) {
  const { t } = useTranslation('platform');
  const dotClass =
    e.status === 'up'
      ? 'bg-green-500'
      : e.status === 'down'
        ? 'bg-red-500'
        : 'bg-gray-300';
  return (
    <li className="flex items-center px-4 py-2">
      <span
        className={`mr-3 inline-block h-2.5 w-2.5 rounded-full ${dotClass}`}
        aria-label={t(`health.status.${e.status}`)}
      />
      <span className="flex-1 font-medium">{e.displayName}</span>
      <span className="w-20 text-sm">{t(`health.status.${e.status}`)}</span>
      <span className="w-40 text-xs text-muted-fg">
        {e.lastCheckAt ? t('health.lastChecked', { ago: relative(e.lastCheckAt) }) : '—'}
      </span>
      {e.errorSummary && (e.status === 'down' || e.status === 'unknown') && (
        <span
          className={`ml-4 max-w-xs truncate text-xs ${e.status === 'down' ? 'text-red-700' : 'text-amber-700'}`}
          title={e.errorSummary}
        >
          {e.errorSummary}
        </span>
      )}
    </li>
  );
}

function relative(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return `${Math.floor(ms / 1000)}s`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m`;
  return `${Math.floor(ms / 3_600_000)}h`;
}
