import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

export function NotAuthorizedPage() {
  const { t } = useTranslation('common');
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-xl font-semibold">403 — {t('unauthorized.title')}</h1>
      <p className="text-sm text-muted-fg">{t('unauthorized.message')}</p>
      <Link to="/" className="mt-4 text-sm underline">
        {t('actions.goHome')}
      </Link>
    </div>
  );
}
