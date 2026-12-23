import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, SecondaryButton } from '@/components/ui';

const NO_NEWS_MS = 30_000;

/**
 * The way out of an operation of which nothing is heard: svc does not answer, or is an
 * older one that says only once that it failed (web-059-05, web-060-03). `news` changes with everything heard.
 */
export function NoNewsNotice({ news, text, onLeave }: { news: number; text: string; onLeave: () => void }) {
  const { t } = useTranslation('vault');
  const [quietSince, setQuietSince] = useState<number | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setQuietSince(news), NO_NEWS_MS);
    return () => clearTimeout(id);
  }, [news]);

  if (quietSince !== news) return null;
  return (
    <Banner intent="warning" role="alert">
      <p>{text}</p>
      <SecondaryButton type="button" className="mt-2" onClick={onLeave}>{t('wizard.common.close')}</SecondaryButton>
    </Banner>
  );
}
