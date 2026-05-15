import { useTranslation } from 'react-i18next';

export function SchedulesPage() {
  const { t } = useTranslation(['settings', 'common']);
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-semibold">{t('settings:schedules.page.title')}</h1>
      <p className="mt-1 text-sm text-muted-fg">
        {t('settings:schedules.list.empty.description')}
      </p>
    </div>
  );
}
