import { useTranslation } from 'react-i18next';

export function FailedRunsPage() {
  const { t } = useTranslation('platform');
  return <h1 className="text-2xl font-semibold">{t('failedRuns.title')}</h1>;
}
