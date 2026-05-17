import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface ApiKeyCredentialsFormProps {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

export function ApiKeyCredentialsForm({ value, onChange }: ApiKeyCredentialsFormProps) {
  const { t } = useTranslation('settings');
  const apiKey = (value.apiKey as string | undefined) ?? '';

  function update(patch: Record<string, unknown>) {
    onChange({ ...value, ...patch });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="connector-api-key">{t('connectors.form.apiKey.label')}</Label>
        <Input
          id="connector-api-key"
          type="password"
          value={apiKey}
          onChange={(e) => update({ apiKey: e.target.value })}
          placeholder={t('connectors.form.apiKey.placeholder')}
          autoComplete="off"
        />
        <p className="text-xs text-muted-fg">{t('connectors.form.apiKey.helpHint')}</p>
      </div>
    </div>
  );
}
