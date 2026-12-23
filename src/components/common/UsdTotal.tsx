import { useTranslation } from 'react-i18next';
import { formatUsdCents } from '@/lib/format/money';

/**
 * A sum of costs. `unknownEvents` are those whose model has no price: the sum leaves them out, so they
 * are named beside it, and where nothing else is in it there is no amount, not even 0 (D100).
 */
export function UsdTotal({ cents, unknownEvents = 0 }: { cents: string; unknownEvents?: string | number }) {
  const { t } = useTranslation('common');
  const count = Number(unknownEvents);
  if (count === 0) return <>{formatUsdCents(cents)}</>;
  return (
    <>
      {cents === '0' ? t('cost.unknown') : formatUsdCents(cents)}
      <span className="block text-xs font-normal text-muted-fg" title={t('cost.unknownWhy')}>
        {t('cost.unknownEvents', { count })}
      </span>
    </>
  );
}
