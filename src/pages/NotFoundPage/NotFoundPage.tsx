import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

export function NotFoundPage() {
  const { t } = useTranslation('common');
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-xl font-semibold">{t('notFound.title')}</h1>
      <p className="text-sm text-muted-fg">{t('notFound.message')}</p>
      <Link to="/" className="mt-4 text-sm underline">
        {t('actions.goHome')}
      </Link>
    </div>
  );
}
