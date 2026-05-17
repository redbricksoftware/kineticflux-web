import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConnectorAuthTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

// Mirror the class-validator regexes on the GenericHttp*CredentialsDTO classes so
// users see errors before submit. Server-side validation remains authoritative.
// RFC-7230 token characters: https://datatracker.ietf.org/doc/html/rfc7230#section-3.2.6
const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HTTPS_RE = /^https:\/\//;

interface GenericHttpCredentialsFormProps {
  value: Record<string, unknown>;
  authType: ConnectorAuthTypeENUM;
  onChange: (creds: Record<string, unknown>) => void;
  onAuthTypeChange: (authType: ConnectorAuthTypeENUM) => void;
}

const AUTH_TYPE_OPTIONS: Array<{ value: ConnectorAuthTypeENUM; labelKey: string }> = [
  {
    value: ConnectorAuthTypeENUM.NONE,
    labelKey: 'connectors.form.genericHttp.authMethod.none',
  },
  {
    value: ConnectorAuthTypeENUM.BEARER,
    labelKey: 'connectors.form.genericHttp.authMethod.bearer',
  },
  {
    value: ConnectorAuthTypeENUM.BASIC,
    labelKey: 'connectors.form.genericHttp.authMethod.basic',
  },
  {
    value: ConnectorAuthTypeENUM.API_KEY,
    labelKey: 'connectors.form.genericHttp.authMethod.apiKey',
  },
  {
    value: ConnectorAuthTypeENUM.OAUTH2_CLIENT_CREDENTIALS,
    labelKey: 'connectors.form.genericHttp.authMethod.oauth2ClientCredentials',
  },
];

export function GenericHttpCredentialsForm({
  value,
  authType,
  onChange,
  onAuthTypeChange,
}: GenericHttpCredentialsFormProps) {
  const { t } = useTranslation('settings');

  function handleAuthTypeChange(newAuthType: ConnectorAuthTypeENUM) {
    // Clear credentials when switching auth method — do not carry fields across boundaries.
    onChange({});
    onAuthTypeChange(newAuthType);
  }

  function update(patch: Record<string, unknown>) {
    onChange({ ...value, ...patch });
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Auth method radio group */}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">
          {t('connectors.form.genericHttp.authMethod.label')}
        </legend>
        <div className="flex flex-col gap-1.5 pt-1">
          {AUTH_TYPE_OPTIONS.map((opt) => (
            <label key={opt.value} className="flex items-center gap-2 cursor-pointer text-sm">
              <input
                type="radio"
                name="generic-http-auth-type"
                value={opt.value}
                checked={authType === opt.value}
                onChange={() => handleAuthTypeChange(opt.value)}
                className="accent-primary"
              />
              {t(opt.labelKey)}
            </label>
          ))}
        </div>
      </fieldset>

      {/* Per-mode credential sub-form */}
      {authType === ConnectorAuthTypeENUM.NONE && (
        <NoneForm t={t} />
      )}
      {authType === ConnectorAuthTypeENUM.BEARER && (
        <BearerForm value={value} t={t} update={update} />
      )}
      {authType === ConnectorAuthTypeENUM.BASIC && (
        <BasicForm value={value} t={t} update={update} />
      )}
      {authType === ConnectorAuthTypeENUM.API_KEY && (
        <ApiKeyForm value={value} t={t} update={update} />
      )}
      {authType === ConnectorAuthTypeENUM.OAUTH2_CLIENT_CREDENTIALS && (
        <OAuth2ClientCredentialsForm value={value} t={t} update={update} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sub-forms
// ---------------------------------------------------------------------------

interface SubFormProps {
  value: Record<string, unknown>;
  t: (key: string) => string;
  update: (patch: Record<string, unknown>) => void;
}

function NoneForm({ t }: Pick<SubFormProps, 't'>) {
  return (
    <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-sm text-muted-fg">
      {t('connectors.form.genericHttp.noneHelpText')}
    </p>
  );
}

function BearerForm({ value, t, update }: SubFormProps) {
  const token = (value.token as string | undefined) ?? '';
  const [touched, setTouched] = useState(false);
  const tokenError = touched && token.length === 0 ? t('connectors.form.genericHttp.bearer.tokenError') : null;

  return (
    <Field
      id="generic-http-bearer-token"
      label={t('connectors.form.genericHttp.bearer.tokenLabel')}
      error={tokenError}
      hint={t('connectors.form.genericHttp.bearer.tokenHint')}
    >
      <Input
        id="generic-http-bearer-token"
        type="password"
        value={token}
        onChange={(e) => {
          setTouched(true);
          update({ token: e.target.value });
        }}
        placeholder={t('connectors.form.genericHttp.bearer.tokenPlaceholder')}
        autoComplete="off"
      />
    </Field>
  );
}

function BasicForm({ value, t, update }: SubFormProps) {
  const username = (value.username as string | undefined) ?? '';
  const password = (value.password as string | undefined) ?? '';
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);

  const usernameError =
    usernameTouched && username.length === 0
      ? t('connectors.form.genericHttp.basic.usernameError')
      : null;
  const passwordError =
    passwordTouched && password.length === 0
      ? t('connectors.form.genericHttp.basic.passwordError')
      : null;

  return (
    <div className="flex flex-col gap-3">
      <Field
        id="generic-http-basic-username"
        label={t('connectors.form.genericHttp.basic.usernameLabel')}
        error={usernameError}
      >
        <Input
          id="generic-http-basic-username"
          type="text"
          value={username}
          onChange={(e) => {
            setUsernameTouched(true);
            update({ username: e.target.value });
          }}
          placeholder={t('connectors.form.genericHttp.basic.usernamePlaceholder')}
          autoComplete="off"
        />
      </Field>
      <Field
        id="generic-http-basic-password"
        label={t('connectors.form.genericHttp.basic.passwordLabel')}
        error={passwordError}
      >
        <Input
          id="generic-http-basic-password"
          type="password"
          value={password}
          onChange={(e) => {
            setPasswordTouched(true);
            update({ password: e.target.value });
          }}
          placeholder={t('connectors.form.genericHttp.basic.passwordPlaceholder')}
          autoComplete="off"
        />
      </Field>
    </div>
  );
}

function ApiKeyForm({ value, t, update }: SubFormProps) {
  // headerName defaults to X-API-Key per spec §2.4
  const headerName = (value.headerName as string | undefined) ?? 'X-API-Key';
  const apiValue = (value.value as string | undefined) ?? '';

  const headerNameError =
    headerName && !HEADER_NAME_RE.test(headerName)
      ? t('connectors.form.genericHttp.apiKey.headerNameError')
      : null;

  return (
    <div className="flex flex-col gap-3">
      <Field
        id="generic-http-apikey-headername"
        label={t('connectors.form.genericHttp.apiKey.headerNameLabel')}
        error={headerNameError}
        hint={t('connectors.form.genericHttp.apiKey.headerNameHint')}
      >
        <Input
          id="generic-http-apikey-headername"
          type="text"
          value={headerName}
          onChange={(e) => update({ headerName: e.target.value })}
          placeholder={t('connectors.form.genericHttp.apiKey.headerNamePlaceholder')}
          autoComplete="off"
        />
      </Field>
      <Field
        id="generic-http-apikey-value"
        label={t('connectors.form.genericHttp.apiKey.valueLabel')}
      >
        <Input
          id="generic-http-apikey-value"
          type="password"
          value={apiValue}
          onChange={(e) => update({ value: e.target.value })}
          placeholder={t('connectors.form.genericHttp.apiKey.valuePlaceholder')}
          autoComplete="off"
        />
      </Field>
    </div>
  );
}

function OAuth2ClientCredentialsForm({ value, t, update }: SubFormProps) {
  const clientId = (value.clientId as string | undefined) ?? '';
  const clientSecret = (value.clientSecret as string | undefined) ?? '';
  const tokenUrl = (value.tokenUrl as string | undefined) ?? '';
  const scopes = (value.scopes as string | undefined) ?? '';

  const [tokenUrlTouched, setTokenUrlTouched] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const tokenUrlError = (() => {
    if (tokenUrlTouched && tokenUrl.length === 0) {
      return t('connectors.form.genericHttp.oauth2.tokenUrlRequiredError');
    }
    if (tokenUrl && !HTTPS_RE.test(tokenUrl)) {
      return t('connectors.form.genericHttp.oauth2.tokenUrlError');
    }
    return null;
  })();

  return (
    <div className="flex flex-col gap-3">
      <Field
        id="generic-http-oauth2-client-id"
        label={t('connectors.form.genericHttp.oauth2.clientIdLabel')}
      >
        <Input
          id="generic-http-oauth2-client-id"
          type="text"
          value={clientId}
          onChange={(e) => update({ clientId: e.target.value })}
          placeholder={t('connectors.form.genericHttp.oauth2.clientIdPlaceholder')}
          autoComplete="off"
        />
      </Field>

      <Field
        id="generic-http-oauth2-client-secret"
        label={t('connectors.form.genericHttp.oauth2.clientSecretLabel')}
      >
        <Input
          id="generic-http-oauth2-client-secret"
          type="password"
          value={clientSecret}
          onChange={(e) => update({ clientSecret: e.target.value })}
          placeholder={t('connectors.form.genericHttp.oauth2.clientSecretPlaceholder')}
          autoComplete="off"
        />
      </Field>

      <Field
        id="generic-http-oauth2-token-url"
        label={t('connectors.form.genericHttp.oauth2.tokenUrlLabel')}
        error={tokenUrlError}
        hint={t('connectors.form.genericHttp.oauth2.tokenUrlHint')}
      >
        <Input
          id="generic-http-oauth2-token-url"
          type="text"
          value={tokenUrl}
          onChange={(e) => {
            setTokenUrlTouched(true);
            update({ tokenUrl: e.target.value });
          }}
          placeholder={t('connectors.form.genericHttp.oauth2.tokenUrlPlaceholder')}
          autoComplete="off"
        />
      </Field>

      <button
        type="button"
        onClick={() => setAdvancedOpen((v) => !v)}
        aria-expanded={advancedOpen}
        className="flex items-center gap-1 text-xs font-medium text-muted-fg hover:text-fg self-start"
      >
        {advancedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {t('connectors.form.genericHttp.oauth2.advancedSection')}
      </button>

      {advancedOpen && (
        <div className="flex flex-col gap-3 pl-4 border-l border-border">
          <Field
            id="generic-http-oauth2-scopes"
            label={t('connectors.form.genericHttp.oauth2.scopesLabel')}
            hint={t('connectors.form.genericHttp.oauth2.scopesHint')}
          >
            <Input
              id="generic-http-oauth2-scopes"
              type="text"
              value={scopes}
              onChange={(e) => update({ scopes: e.target.value || undefined })}
              placeholder={t('connectors.form.genericHttp.oauth2.scopesPlaceholder')}
              autoComplete="off"
            />
          </Field>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared Field wrapper (mirrors AdpCredentialsForm pattern)
// ---------------------------------------------------------------------------

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string | null;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className={cn('text-xs text-destructive')}>{error}</p>}
      {!error && hint && <p className="text-xs text-muted-fg">{hint}</p>}
    </div>
  );
}
