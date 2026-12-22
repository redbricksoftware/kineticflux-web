import { useTranslation } from 'react-i18next';
import { Input, SecondaryButton } from '@/components/ui';

interface Props {
  minShares: number;
  maxShares: number;
  value: string[];
  onChange: (next: string[]) => void;
}

export function ShareCollectorList({ minShares, maxShares, value, onChange }: Props) {
  const { t } = useTranslation('vault');

  function setShare(i: number, s: string) {
    const next = value.slice();
    next[i] = s;
    onChange(next);
  }

  function add() {
    if (value.length < maxShares) onChange([...value, '']);
  }

  return (
    <div className="space-y-2">
      {value.map((share, i) => (
        <label key={`share-${i}`} className="block">
          <div className="text-xs font-medium text-muted-fg">
            {t('wizard.recover.step2.shareLabel', { i: i + 1 })}
          </div>
          <Input
            type="text"
            value={share}
            onChange={(e) => setShare(i, e.target.value)}
            className="mt-1 w-full font-mono text-xs"
          />
        </label>
      ))}
      <SecondaryButton
        type="button"
        aria-label={t('shareCollector.addShareAria')}
        disabled={value.length >= maxShares}
        onClick={add}
        className="text-xs text-blue-600 disabled:text-zinc-400 dark:text-blue-400"
      >
        {t('wizard.recover.step2.addShare')}
      </SecondaryButton>
      {value.filter(Boolean).length < minShares && (
        <div className="text-xs text-muted-fg">{t('wizard.recover.step2.minShares')}</div>
      )}
    </div>
  );
}
