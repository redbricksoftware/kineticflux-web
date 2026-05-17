import { useTranslation } from 'react-i18next';

export function DashboardPage() {
  const { t } = useTranslation('platform');
  return <h1 className="text-2xl font-semibold">{t('dashboard.title')}</h1>;
}
