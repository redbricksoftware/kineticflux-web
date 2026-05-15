import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SecretKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useCreateSecretRef, useSecretRefs } from '@/api/secret-refs/useSecretRefs';

interface Props {
  organizationId: string;
  kind?: SecretKindENUM;
  value?: string;
  disabled?: boolean;
  onChange: (secretRefId: string) => void;
}

export function SecretPicker({ organizationId, kind, value, disabled = false, onChange }: Props) {
  const { t } = useTranslation(['canvas', 'common', 'settings']);
  const { data: refs, isLoading } = useSecretRefs(organizationId, kind);
  const create = useCreateSecretRef(organizationId, kind);
  const [mode, setMode] = useState<'pick' | 'create'>('pick');
  const [newName, setNewName] = useState('');
  const [newValue, setNewValue] = useState('');

  if (isLoading) return <span className="text-sm text-muted-foreground">{t('common:status.loading')}</span>;

  if (mode === 'create') {
    const submit = async () => {
      if (disabled) return;
      try {
        const created = await create.mutateAsync({ name: newName, kind: kind ?? SecretKindENUM.GENERIC, value: newValue });
        onChange(created.secretRefId);
        setMode('pick');
        setNewName(''); setNewValue('');
      } catch {
        // create.isError handles user-facing display
      }
    };
    return (
      <div className="flex flex-col gap-2">
        <input
          placeholder={t('common:label.name')}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          data-testid="secret-picker-name"
          className="rounded border px-2 py-1 text-sm"
          disabled={disabled}
        />
        <input
          type="password"
          placeholder={t('canvas:secretPicker.valuePlaintext')}
          value={newValue}
          onChange={(e) => setNewValue(e.target.value)}
          data-testid="secret-picker-value"
          className="rounded border px-2 py-1 text-sm"
          disabled={disabled}
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={submit}
            disabled={disabled || create.isPending || !newName || !newValue}
            data-testid="secret-picker-save"
            className="rounded bg-primary px-2 py-1 text-sm text-primary-foreground disabled:opacity-50"
          >
            {create.isPending ? t('common:actions.saving') : t('common:actions.save')}
          </button>
          <button
            type="button"
            onClick={() => { setMode('pick'); setNewName(''); setNewValue(''); }}
            className="rounded border px-2 py-1 text-sm"
            disabled={disabled}
          >
            {t('common:actions.cancel')}
          </button>
        </div>
        {create.isError && <span role="alert" className="text-sm text-red-600">{(create.error as Error).message}</span>}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        data-testid="secret-picker-select"
        className="min-w-0 flex-1 rounded border px-2 py-1 text-sm"
        disabled={disabled}
      >
        <option value="">{t('canvas:secretPicker.pickPrompt')}</option>
        {(refs ?? []).map((r) => (
          <option key={r.secretRefId} value={r.secretRefId}>{r.name}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => {
          if (disabled) return;
          setMode('create');
        }}
        data-testid="secret-picker-new"
        className="shrink-0 rounded border px-2 py-1 text-sm"
        disabled={disabled}
      >
        + {t('common:actions.add')}
      </button>
    </div>
  );
}
