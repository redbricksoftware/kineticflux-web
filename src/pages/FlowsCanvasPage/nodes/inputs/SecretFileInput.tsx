import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { SecretKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useCreateSecretRef } from '@/api/secret-refs/useSecretRefs';

interface Props {
  organizationId: string;
  value: unknown;
  onChange: (secretRefId: string) => void;
}

export function SecretFileInput({ organizationId, value, onChange }: Props) {
  const { t } = useTranslation('canvas');
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const create = useCreateSecretRef(organizationId, SecretKindENUM.GENERIC);

  const v = typeof value === 'string' && value.length > 0 ? value : undefined;

  if (v) {
    return (
      <div className="flex items-center gap-2 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
        <span>{t('input.secretFile.bound', { id: v.slice(0, 8) })}</span>
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={t('input.secretFile.clear')}
          className="ml-auto text-muted-fg hover:text-red-600 dark:hover:text-red-400"
        >
          {t('input.secretFile.clearLabel')}
        </button>
      </div>
    );
  }

  const onSelect = async (file: File) => {
    const text = await file.text();
    const created = await create.mutateAsync({
      name: `${file.name}-${Date.now()}`,
      kind: SecretKindENUM.GENERIC,
      value: text,
    });
    onChange(created.secretRefId);
  };

  return (
    <label
      htmlFor={inputId}
      className="flex cursor-pointer items-center gap-2 rounded border border-dashed border-input px-2 py-2 text-[11px] text-muted-fg hover:border-ring"
    >
      <span>{t('input.secretFile.dropOrClick')}</span>
      <input
        ref={fileRef}
        id={inputId}
        data-testid="secret-file-input"
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onSelect(f);
        }}
      />
    </label>
  );
}
