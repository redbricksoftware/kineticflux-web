import { useId } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  options: readonly string[];
  value: unknown;
  onChange: (v: string[]) => void;
}

export function MultiselectInput({ options, value, onChange }: Props) {
  const selected: string[] = Array.isArray(value) ? (value as string[]) : [];
  const { t } = useTranslation('canvas');
  const id = useId();
  const gone = selected.filter((v) => !options.includes(v));
  return (
    <div className="flex flex-col gap-1">
      {[...options, ...gone].map((o, i) => {
        const checked = selected.includes(o);
        const goneId = i >= options.length ? `${id}-${i}` : undefined;
        return (
          <label key={o} className="flex items-center gap-1.5 text-[11px]">
            <input
              type="checkbox"
              checked={checked}
              aria-label={o}
              aria-describedby={goneId}
              onChange={() =>
                onChange(checked ? selected.filter((v) => v !== o) : [...selected, o])
              }
            />
            <span>{o}</span>
            {goneId && <span id={goneId} className="text-[10px] text-amber-700 dark:text-amber-400">{t('input.notOfferedInList', { value: o })}</span>}
          </label>
        );
      })}
    </div>
  );
}
