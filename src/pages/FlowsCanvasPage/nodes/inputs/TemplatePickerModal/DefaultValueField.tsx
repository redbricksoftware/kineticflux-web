import { useId } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  value: string;
  onChange: (v: string) => void;
}

export function DefaultValueField({ value, onChange }: Props) {
  const { t } = useTranslation('template-picker');
  const inputId = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-[10px] font-medium text-muted-fg">
        {t('default_value_label')}
      </label>
      <input
        id={inputId}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('default_value_help')}
        className="rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px] w-full"
      />
    </div>
  );
}
