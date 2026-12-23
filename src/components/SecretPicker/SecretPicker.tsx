import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { messageFor } from '@/lib/httpError';
import { Paperclip } from 'lucide-react';
import { SecretKindENUM } from '@kineticflux/shared-dto/enums/index';
import { isForFlows } from '@/lib/secretRefs';
import { useCreateSecretRef, useSecretRefs } from '@/api/secret-refs/useSecretRefs';
import { SaveButton, SecondaryButton, CancelButton, Select, Input, Field, ErrorMessage, UnsavedWork } from '@/components/ui';

interface Props {
  organizationId: string;
  kind?: SecretKindENUM;
  value?: string;
  disabled?: boolean;
  onChange: (secretRefId: string) => void;
}

/** Picks a secret for an input of a flow, so only from those that a flow may use. */
export function SecretPicker({ organizationId, kind, value, disabled = false, onChange }: Props) {
  const { t } = useTranslation(['canvas', 'common', 'settings']);
  const { data: refs, isLoading } = useSecretRefs(organizationId, kind);
  const create = useCreateSecretRef(organizationId, kind);
  const [mode, setMode] = useState<'pick' | 'create'>('pick');
  const [newName, setNewName] = useState('');
  const [newValue, setNewValue] = useState('');
  // Tracks whether the value was sourced from a file. When set, the value
  // contains multi-line content (e.g. a PEM) that single-line text inputs
  // would mangle, so we hide the value textarea entirely and surface a
  // "✓ filename" badge in its place.
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (isLoading) return <span className="text-sm text-zinc-500">{t('common:status.loading')}</span>;

  const resetCreate = () => {
    setMode('pick');
    setNewName('');
    setNewValue('');
    setFileName(null);
  };

  if (mode === 'create') {
    const submit = async () => {
      if (disabled) return;
      try {
        const created = await create.mutateAsync({ name: newName, kind: kind ?? SecretKindENUM.GENERIC, value: newValue });
        onChange(created.secretRefId);
        resetCreate();
      } catch {
        // create.isError handles user-facing display
      }
    };
    const onFile = async (file: File) => {
      const text = await file.text();
      setNewValue(text);
      setFileName(file.name);
      if (!newName) setNewName(file.name);
    };
    return (
      <div className="flex flex-col gap-2">
        <UnsavedWork active={newName !== '' || newValue !== ''} />
        <Input
          placeholder={t('common:label.name')}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          data-testid="secret-picker-name"
          disabled={disabled}
        />
        {fileName ? (
          <div
            data-testid="secret-picker-file-badge"
            className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs"
          >
            <Paperclip size={12} aria-hidden="true" />
            <span className="truncate">{fileName}</span>
            <button
              type="button"
              onClick={() => { setFileName(null); setNewValue(''); }}
              data-testid="secret-picker-file-clear"
              className="ml-auto text-zinc-600 hover:text-red-600"
              aria-label={t('canvas:secretPicker.fileClear')}
            >
              {t('canvas:secretPicker.fileClearLabel')}
            </button>
          </div>
        ) : (
          <Input
            type="password"
            autoComplete="new-password"
            placeholder={t('canvas:secretPicker.valuePlaintext')}
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            data-testid="secret-picker-value"
            disabled={disabled}
          />
        )}
        <input
          ref={fileInputRef}
          type="file"
          data-testid="secret-picker-file-input"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            // Reset the input element value so picking the same file twice in a row
            // still fires onChange (browsers de-dupe identical values otherwise).
            if (fileInputRef.current) fileInputRef.current.value = '';
            if (f) void onFile(f);
          }}
        />
        <div className="flex gap-2">
          <SaveButton
            type="button"
            onClick={submit}
            disabled={disabled || create.isPending || !newName || !newValue}
            data-testid="secret-picker-save"
          >
            {create.isPending ? t('common:actions.saving') : t('common:actions.save')}
          </SaveButton>
          <SecondaryButton
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled}
            data-testid="secret-picker-upload"
          >
            <Paperclip size={12} aria-hidden="true" />
            {t('canvas:secretPicker.uploadFile')}
          </SecondaryButton>
          <CancelButton
            type="button"
            onClick={resetCreate}
            disabled={disabled}
          >
            {t('common:actions.cancel')}
          </CancelButton>
        </div>
        {create.isError && <span role="alert" className="text-sm text-red-600">{messageFor(create.error, t)}</span>}
      </div>
    );
  }

  // Saved before svc refused it: shown, so that it is clear what has to be replaced.
  const reserved = refs?.find((r) => r.secretRefId === value && !isForFlows(r));

  return (
    <Field className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Select
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          data-testid="secret-picker-select"
          className="min-w-0 flex-1"
          disabled={disabled}
          invalid={Boolean(reserved)}
        >
          <option value="">{t('canvas:secretPicker.pickPrompt')}</option>
          {reserved && <option value={reserved.secretRefId} disabled>{reserved.name}</option>}
          {(refs ?? []).filter(isForFlows).map((r) => (
            <option key={r.secretRefId} value={r.secretRefId}>{r.name}</option>
          ))}
        </Select>
        <SecondaryButton
          type="button"
          onClick={() => {
            if (disabled) return;
            setMode('create');
          }}
          data-testid="secret-picker-new"
          disabled={disabled}
        >
          + {t('common:actions.add')}
        </SecondaryButton>
      </div>
      {reserved && <ErrorMessage role="alert" className="text-xs">{t('canvas:secretPicker.reserved')}</ErrorMessage>}
    </Field>
  );
}
