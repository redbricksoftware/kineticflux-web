import { useTranslation } from 'react-i18next';
import { AppLink, Heading, Text } from '@/components/ui';

export function NotFoundPage() {
  const { t } = useTranslation('common');
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
      <Heading>{t('notFound.title')}</Heading>
      <Text>{t('notFound.message')}</Text>
      <AppLink href="/" className="mt-4">
        {t('actions.goHome')}
      </AppLink>
    </div>
  );
}
