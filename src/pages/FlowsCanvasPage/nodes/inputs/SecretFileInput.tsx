import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import { isForFlows } from '@/lib/secretRefs';
import { useCreateSecretRef, useSecretRefs } from '@/api/secret-refs/useSecretRefs';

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
  const [uploadError, setUploadError] = useState<string | null>(null);

  const v = typeof value === 'string' && value.length > 0 ? value : undefined;
  const { data: refs } = useSecretRefs(v ? organizationId : '');
  const reserved = refs?.some((r) => r.secretRefId === v && !isForFlows(r)) ?? false;

  if (v) {
    return (
      <div className="flex flex-col gap-1">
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
        {reserved && <span role="alert" className="text-[10px] text-red-600 dark:text-red-400">{t('secretPicker.reserved')}</span>}
      </div>
    );
  }

  // web-25-F4: guard against accidentally selecting a huge file (e.g. a DB dump)
  // that would buffer the entire content in the browser heap and ship it as a
  // secret value. Certificate/key material is always a few KB at most.
  const MAX_FILE_BYTES = 512 * 1024; // 512 KB

  const onSelect = async (file: File) => {
    setUploadError(null);
    if (file.size > MAX_FILE_BYTES) {
      setUploadError(t('input.secretFile.fileTooLarge', { maxKb: MAX_FILE_BYTES / 1024 }));
      return;
    }
    try {
      const text = await file.text();
      const created = await create.mutateAsync({
        name: `${file.name}-${Date.now()}`,
        kind: SecretKindENUM.GENERIC,
        value: text,
      });
      onChange(created.secretRefId);
    } catch (err: unknown) {
      setUploadError(refusalReasonOf(err, t) ?? t('input.secretFile.uploadError'));
    }
  };

  const isPending = create.isPending;

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={inputId}
        className={
          'flex cursor-pointer items-center gap-2 rounded border border-dashed px-2 py-2 text-[11px] ' +
          (isPending
            ? 'border-input text-muted-fg opacity-60 cursor-not-allowed'
            : 'border-input text-muted-fg hover:border-ring')
        }
      >
        <span>
          {isPending ? t('input.secretFile.uploading') : t('input.secretFile.dropOrClick')}
        </span>
        <input
          ref={fileRef}
          id={inputId}
          data-testid="secret-file-input"
          type="file"
          className="hidden"
          disabled={isPending}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onSelect(f);
          }}
        />
      </label>
      {uploadError && (
        <span role="alert" className="text-[10px] text-red-600 dark:text-red-400">
          {uploadError}
        </span>
      )}
    </div>
  );
}
