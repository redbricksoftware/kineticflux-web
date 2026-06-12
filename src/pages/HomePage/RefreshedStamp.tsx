import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  /**
   * The epoch-ms timestamp of the most recent successful data fetch (e.g.
   * `dataUpdatedAt` from react-query). When provided the counter reflects real
   * data freshness instead of time-on-page. Omit to fall back to a page-mount
   * counter (legacy behaviour — callers should upgrade to pass this).
   */
  dataUpdatedAt?: number;
}

export function RefreshedStamp({ dataUpdatedAt }: Props) {
  const { t } = useTranslation('common');
  // Track a re-render ticker so the elapsed seconds stay live.
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const since = dataUpdatedAt ?? Date.now();
  const seconds = Math.max(0, Math.floor((Date.now() - since) / 1000));

  return <span className="text-xs text-muted-fg">{t('dashboard.refreshedAgo', { seconds })}</span>;
}
