import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface AzureBlobCredentialsFormProps {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

export function AzureBlobCredentialsForm({ value, onChange }: AzureBlobCredentialsFormProps) {
  const { t } = useTranslation('settings');
  const accountName = (value.accountName as string | undefined) ?? '';
  const accountKey = (value.accountKey as string | undefined) ?? '';

  function update(patch: Record<string, unknown>) {
    onChange({ ...value, ...patch });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="azure-blob-account-name">{t('connectors.form.azureBlob.accountNameLabel')}</Label>
        <Input
          id="azure-blob-account-name"
          type="text"
          value={accountName}
          onChange={(e) => update({ accountName: e.target.value })}
          placeholder={t('connectors.form.azureBlob.accountNamePlaceholder')}
          autoComplete="off"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="azure-blob-account-key">{t('connectors.form.azureBlob.accountKeyLabel')}</Label>
        <Input
          id="azure-blob-account-key"
          type="password"
          value={accountKey}
          onChange={(e) => update({ accountKey: e.target.value })}
          placeholder={t('connectors.form.azureBlob.accountKeyPlaceholder')}
          autoComplete="off"
        />
        <p className="text-xs text-muted-fg">{t('connectors.form.azureBlob.helpHint')}</p>
      </div>
    </div>
  );
}
