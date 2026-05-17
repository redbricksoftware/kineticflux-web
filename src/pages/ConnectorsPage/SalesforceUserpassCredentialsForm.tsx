import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface SalesforceUserpassCredentialsFormProps {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

export function SalesforceUserpassCredentialsForm({ value, onChange }: SalesforceUserpassCredentialsFormProps) {
  const { t } = useTranslation('settings');
  const loginUrl = (value.loginUrl as string | undefined) ?? 'https://login.salesforce.com';
  const username = (value.username as string | undefined) ?? '';
  const password = (value.password as string | undefined) ?? '';
  const securityToken = (value.securityToken as string | undefined) ?? '';

  function update(patch: Record<string, unknown>) {
    onChange({ loginUrl, username, password, securityToken, ...patch });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sf-login-url">{t('connectors.form.salesforce.loginUrlLabel')}</Label>
        <Input
          id="sf-login-url"
          type="text"
          value={loginUrl}
          onChange={(e) => update({ loginUrl: e.target.value })}
          placeholder="https://login.salesforce.com"
          autoComplete="off"
        />
        <p className="text-xs text-muted-fg">{t('connectors.form.salesforce.loginUrlHint')}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sf-username">{t('connectors.form.salesforce.usernameLabel')}</Label>
        <Input
          id="sf-username"
          type="text"
          value={username}
          onChange={(e) => update({ username: e.target.value })}
          placeholder="integration@example.com"
          autoComplete="off"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sf-password">{t('connectors.form.salesforce.passwordLabel')}</Label>
        <Input
          id="sf-password"
          type="password"
          value={password}
          onChange={(e) => update({ password: e.target.value })}
          autoComplete="off"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="sf-token">{t('connectors.form.salesforce.securityTokenLabel')}</Label>
        <Input
          id="sf-token"
          type="password"
          value={securityToken}
          onChange={(e) => update({ securityToken: e.target.value })}
          autoComplete="off"
        />
        <p className="text-xs text-muted-fg">{t('connectors.form.salesforce.securityTokenHint')}</p>
      </div>
    </div>
  );
}
