import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { SignInWithGoogleButton } from './SignInWithGoogleButton';
import { useGoogleOauthStatus } from '@/api/connectors/useGoogleOauth';

// Mirror class-validator on GoogleOAuth2CredentialsInputDTO. Server-side
// validation remains authoritative; these are pre-submit hints.
const CLIENT_ID_RE = /^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/;

interface GoogleOAuth2CredentialsFormProps {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  /**
   * When provided, renders the "Sign in with Google" OAuth button above the
   * BYO JSON-paste form. Hidden automatically on deployments without
   * GOOGLE_CLIENT_ID/SECRET env configured. orgId is required to call the
   * OAuth-start endpoint. onOauthConnected fires after the popup
   * successfully creates an instance; the parent dialog uses it to close
   * itself.
   */
  orgId?: string;
  onOauthConnected?: (connectorInstanceId: string, accountEmail: string) => void;
}

/**
 * Two ingress paths in one form (per Phase 7 spec §5):
 *
 * 1. **OAuth popup** (when GOOGLE_CLIENT_ID env is set on the deployment) —
 *    renders the "Sign in with Google" button. The popup handles the consent
 *    flow + persists the instance via the callback; this form's onChange is
 *    never called in this path.
 *
 * 2. **BYO JSON-paste fallback** (always rendered, but the heading text
 *    differs when the OAuth button is also showing) — 3 text inputs for
 *    client_id, client_secret, refresh_token. The user mints the refresh
 *    token externally (e.g. OAuth 2.0 Playground); svc performs a one-shot
 *    refresh→access exchange to capture grantedScopes before persisting.
 */
export function GoogleOAuth2CredentialsForm({
  value,
  onChange,
  orgId,
  onOauthConnected,
}: GoogleOAuth2CredentialsFormProps) {
  const { t } = useTranslation('settings');
  // Decide whether the OAuth button will render. We can't fully know without
  // hitting the status endpoint, but the same `useGoogleOauthStatus` hook
  // here gives us the answer for the conditional label below ("OR paste"
  // vs. "Paste").
  const { data: statusData } = useGoogleOauthStatus(orgId ?? '', Boolean(orgId));
  const oauthAvailable = Boolean(orgId && onOauthConnected && statusData?.configured);

  const clientId = (value.clientId as string | undefined) ?? '';
  const clientSecret = (value.clientSecret as string | undefined) ?? '';
  const refreshToken = (value.refreshToken as string | undefined) ?? '';

  function update(patch: Record<string, unknown>) {
    onChange({ ...value, ...patch });
  }

  const clientIdError =
    clientId && !CLIENT_ID_RE.test(clientId)
      ? t('connectors.form.google.clientIdError')
      : null;

  return (
    <div className="flex flex-col gap-4">
      {orgId && onOauthConnected && (
        <SignInWithGoogleButton orgId={orgId} onConnected={onOauthConnected} />
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="google-client-id">
          {t(oauthAvailable ? 'connectors.form.google.clientIdLabelOrPaste' : 'connectors.form.google.clientIdLabel')}
        </Label>
        <Input
          id="google-client-id"
          type="text"
          value={clientId}
          onChange={(e) => update({ clientId: e.target.value })}
          placeholder={t('connectors.form.google.clientIdPlaceholder')}
          autoComplete="off"
        />
        {clientIdError && <p className={cn('text-xs text-destructive')}>{clientIdError}</p>}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="google-client-secret">{t('connectors.form.google.clientSecretLabel')}</Label>
        <Input
          id="google-client-secret"
          type="password"
          value={clientSecret}
          onChange={(e) => update({ clientSecret: e.target.value })}
          placeholder={t('connectors.form.google.clientSecretPlaceholder')}
          autoComplete="off"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="google-refresh-token">{t('connectors.form.google.refreshTokenLabel')}</Label>
        <Input
          id="google-refresh-token"
          type="password"
          value={refreshToken}
          onChange={(e) => update({ refreshToken: e.target.value })}
          placeholder={t('connectors.form.google.refreshTokenPlaceholder')}
          autoComplete="off"
        />
        <p className="text-xs text-muted-fg">{t('connectors.form.google.helpHint')}</p>
      </div>
    </div>
  );
}
