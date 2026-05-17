import { useTranslation } from 'react-i18next';

export function AuditLogPage() {
  const { t } = useTranslation('platform');
  return <h1 className="text-2xl font-semibold">{t('auditLog.title')}</h1>;
}
