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
  // Track now in state so the re-render stays pure (no Date.now() calls during
  // render — react-hooks/purity forbids impure functions in the render body).
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // react-query's dataUpdatedAt is 0 (falsy, not nullish) until the first
  // fetch resolves — `??` doesn't catch it, so use `||` (WEB-BUG-020).
  const since = dataUpdatedAt || now;
  const seconds = Math.max(0, Math.floor((now - since) / 1000));

  return <span className="text-xs text-muted-fg">{t('dashboard.refreshedAgo', { seconds })}</span>;
}
