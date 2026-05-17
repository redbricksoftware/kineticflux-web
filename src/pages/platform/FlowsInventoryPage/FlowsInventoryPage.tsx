import { useTranslation } from 'react-i18next';

export function FlowsInventoryPage() {
  const { t } = useTranslation('platform');
  return <h1 className="text-2xl font-semibold">{t('flows.title')}</h1>;
}
