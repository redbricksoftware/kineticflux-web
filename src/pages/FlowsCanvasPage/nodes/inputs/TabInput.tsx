import { useTranslation } from 'react-i18next';

interface Props {
  options: readonly string[];
  value: unknown;
  onChange: (v: string) => void;
}

export function TabInput({ options, value, onChange }: Props) {
  const v = typeof value === 'string' ? value : '';
  const { t } = useTranslation('canvas');
  return (
    <>
      <div className="flex gap-1 rounded border border-input p-0.5">
        {options.map((o) => {
          const active = o === v;
          return (
            <button
              key={o}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(o)}
              className={[
                'flex-1 rounded px-2 py-1 text-[11px]',
                active ? 'bg-fg text-bg' : 'bg-card-bg text-fg hover:bg-muted',
              ].join(' ')}
            >
              {o}
            </button>
          );
        })}
      </div>
      {v !== '' && !options.includes(v) && <span className="text-[10px] text-amber-700 dark:text-amber-400">{t('input.notOffered', { value: v })}</span>}
    </>
  );
}
