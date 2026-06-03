import { useTranslation } from 'react-i18next';
import type { HealthTransitionDTO } from '@/api/platform/platformHealth.types';

export function TransitionList({ transitions }: { transitions: HealthTransitionDTO[] }) {
  const { t } = useTranslation('platform');
  if (transitions.length === 0) {
    return <div className="text-sm text-muted-fg">{t('health.noTransitions')}</div>;
  }
  return (
    <ul className="divide-y rounded border">
      {transitions.map((tr) => (
        <li key={tr.id} className="px-4 py-2 text-sm">
          <span className="mr-2 font-mono">{new Date(tr.atTs).toLocaleString()}</span>
          <span className="mr-2 font-medium">{tr.entityId}</span>
          <span className="mr-2">
            {t(`health.status.${tr.fromStatus}`)} {'→'} {t(`health.status.${tr.toStatus}`)}
          </span>
          {tr.errorSummary && (
            <span className="text-red-700">{tr.errorSummary}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
