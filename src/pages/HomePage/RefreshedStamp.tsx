import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export function RefreshedStamp() {
  const { t } = useTranslation('common');
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return <span className="text-xs text-muted-fg">{t('dashboard.refreshedAgo', { seconds })}</span>;
}
