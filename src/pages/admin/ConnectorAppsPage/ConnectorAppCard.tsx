import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConnectorAppRow, UpsertConnectorOauthAppDTO } from '@/api/connectorApps';
import {
  Input,
  Switch,
  Field,
  Label,
  Description,
  SaveButton,
  DeleteButton,
  SecondaryButton,
  StatusBadge,
  Text,
  UnsavedWork,
} from '@/components/ui';
import { formatDate } from '@/i18n/formatters';

export interface ConnectorAppCardProps {
  app: ConnectorAppRow;
  /** True while the row exists only locally — added via "Add vendor", never PUT. */
  isDraft: boolean;
  busy: boolean;
  /** Resolves true when the write landed, so the card can clear its secret inputs. */
  onSave: (vendor: string, body: UpsertConnectorOauthAppDTO) => Promise<boolean>;
  onDelete: (vendor: string) => void;
  onDiscardDraft: (vendor: string) => void;
}

export function ConnectorAppCard({
  app,
  isDraft,
  busy,
  onSave,
  onDelete,
  onDiscardDraft,
}: ConnectorAppCardProps) {
  const { t } = useTranslation(['admin', 'common']);
  const { vendor } = app;

  const [clientId, setClientId] = useState('');
  const [redirectUri, setRedirectUri] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [signingSecret, setSigningSecret] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [justSaved, setJustSaved] = useState(false);

  // Sync the editable fields from the row (adjust during render, not an
  // effect): re-syncs whenever `app` is a new reference — including the row the
  // PUT response wrote into the list cache — and converges once synced === app.
  // The secret inputs reset to blank on every sync because the API never
  // returns a secret; "nothing typed yet" is the only truthful value to show.
  const [syncedApp, setSyncedApp] = useState<ConnectorAppRow | undefined>(undefined);
  if (app !== syncedApp) {
    setSyncedApp(app);
    setClientId(app.clientId ?? '');
    setRedirectUri(app.redirectUri ?? '');
    setEnabled(app.enabled);
    setClientSecret('');
    setSigningSecret('');
  }

  // Compared against the TRIMMED value so that typing (and removing) stray
  // whitespace neither arms Save nor reaches the payload as a no-op write.
  // These same three flags decide what goes over the wire in handleSave, so the
  // "is it dirty" and "what changed" answers cannot drift apart.
  const trimmedClientId = clientId.trim();
  const trimmedRedirectUri = redirectUri.trim();
  const clientIdChanged = trimmedClientId !== (app.clientId ?? '');
  const redirectUriChanged = trimmedRedirectUri !== (app.redirectUri ?? '');
  const enabledChanged = enabled !== app.enabled;

  const dirty =
    clientIdChanged ||
    redirectUriChanged ||
    enabledChanged ||
    clientSecret.length > 0 ||
    signingSecret.length > 0;

  const secretPlaceholder = (configured: boolean) =>
    configured
      ? t('connectorApps.secretConfiguredPlaceholder')
      : t('connectorApps.secretEmptyPlaceholder');

  async function handleSave() {
    // Send ONLY what actually changed. svc derives the platform-audit record's
    // `changedFields` from which keys are PRESENT in the body rather than from
    // a diff against the stored row (connectorOauthApp.service.ts: the body is
    // filtered on `!== undefined`), so echoing back an unchanged clientId files
    // a compliance record claiming it was rotated. For a credential store that
    // audit trail is the artifact, so the narrowing has to happen here.
    const body: UpsertConnectorOauthAppDTO = {};
    // A create has no prior row to differ from, so every field present in it
    // genuinely IS a change — and `enabled` is sent explicitly rather than
    // relying on svc's create-time default matching the draft default here.
    if (isDraft || enabledChanged) body.enabled = enabled;
    // Empty values are OMITTED rather than sent as '': the write DTO validates
    // clientId with Length(1, 512) and redirectUri with IsUrl, so a blank
    // string is a 400. The API has no "clear this field" verb — blanking an
    // input leaves the stored value alone, and the response re-populates it.
    if (trimmedClientId && clientIdChanged) body.clientId = trimmedClientId;
    if (trimmedRedirectUri && redirectUriChanged) body.redirectUri = trimmedRedirectUri;
    // A secret is write-only, so there is nothing to diff against: typing one
    // IS the change, and leaving it blank means "keep the stored secret".
    if (clientSecret) body.clientSecret = clientSecret;
    if (signingSecret) body.signingSecret = signingSecret;

    if (await onSave(vendor, body)) {
      setClientSecret('');
      setSigningSecret('');
      setJustSaved(true);
    }
  }

  const extraConfigKeys = app.config ? Object.keys(app.config) : [];

  return (
    <div
      data-testid={`connector-app-${vendor}`}
      className="rounded-lg border border-border bg-bg p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-medium text-fg">{vendor}</span>
        {isDraft ? (
          <StatusBadge intent="info">{t('connectorApps.badge.draft')}</StatusBadge>
        ) : (
          <>
            <StatusBadge intent={app.enabled ? 'success' : 'neutral'}>
              {app.enabled ? t('connectorApps.badge.enabled') : t('connectorApps.badge.disabled')}
            </StatusBadge>
            {app.hasClientSecret && (
              <StatusBadge intent="success">{t('connectorApps.badge.clientSecretSet')}</StatusBadge>
            )}
            {app.hasSigningSecret && (
              <StatusBadge intent="success">{t('connectorApps.badge.signingSecretSet')}</StatusBadge>
            )}
          </>
        )}
        <div className="ml-auto flex items-center gap-2">
          {isDraft ? (
            <SecondaryButton type="button" onClick={() => onDiscardDraft(vendor)}>
              {t('connectorApps.discardDraft')}
            </SecondaryButton>
          ) : (
            <DeleteButton type="button" onClick={() => onDelete(vendor)}>
              {t('connectorApps.deleteButton')}
            </DeleteButton>
          )}
        </div>
      </div>

      <UnsavedWork active={dirty} />
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field>
          <Label htmlFor={`client-id-${vendor}`}>{t('connectorApps.clientIdLabel')}</Label>
          <Input
            id={`client-id-${vendor}`}
            data-testid={`client-id-${vendor}`}
            type="text"
            autoComplete="off"
            value={clientId}
            onChange={(e) => {
              setJustSaved(false);
              setClientId(e.target.value);
            }}
          />
        </Field>

        <Field>
          <Label htmlFor={`redirect-uri-${vendor}`}>{t('connectorApps.redirectUriLabel')}</Label>
          <Input
            id={`redirect-uri-${vendor}`}
            data-testid={`redirect-uri-${vendor}`}
            type="text"
            autoComplete="off"
            value={redirectUri}
            onChange={(e) => {
              setJustSaved(false);
              setRedirectUri(e.target.value);
            }}
            placeholder={t('connectorApps.redirectUriPlaceholder')}
          />
        </Field>

        <Field>
          <Label htmlFor={`client-secret-${vendor}`}>{t('connectorApps.clientSecretLabel')}</Label>
          <Input
            id={`client-secret-${vendor}`}
            data-testid={`client-secret-${vendor}`}
            type="password"
            autoComplete="new-password"
            value={clientSecret}
            onChange={(e) => {
              setJustSaved(false);
              setClientSecret(e.target.value);
            }}
            placeholder={secretPlaceholder(app.hasClientSecret)}
          />
        </Field>

        <Field>
          <Label htmlFor={`signing-secret-${vendor}`}>
            {t('connectorApps.signingSecretLabel')}
          </Label>
          <Input
            id={`signing-secret-${vendor}`}
            data-testid={`signing-secret-${vendor}`}
            type="password"
            autoComplete="new-password"
            value={signingSecret}
            onChange={(e) => {
              setJustSaved(false);
              setSigningSecret(e.target.value);
            }}
            placeholder={secretPlaceholder(app.hasSigningSecret)}
          />
        </Field>
      </div>

      {extraConfigKeys.length > 0 && (
        <Field className="mt-4">
          <Label>{t('connectorApps.configLabel')}</Label>
          <pre className="mt-1 overflow-x-auto rounded-md border border-border bg-muted p-2 text-xs text-muted-fg">
            {JSON.stringify(app.config, null, 2)}
          </pre>
          <Description>{t('connectorApps.configReadOnlyNote')}</Description>
        </Field>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Switch
          checked={enabled}
          onChange={(next) => {
            setJustSaved(false);
            setEnabled(next);
          }}
          aria-label={t('connectorApps.enabledAriaLabel', { vendor })}
        />
        <span className="text-sm text-fg">{t('connectorApps.enabledLabel')}</span>
        <SaveButton type="button" onClick={() => void handleSave()} disabled={!dirty || busy}>
          {busy ? t('connectorApps.saving') : t('common:actions.save')}
        </SaveButton>
        {justSaved && !dirty && (
          <Text className="text-sm">{t('connectorApps.savedIndicator')}</Text>
        )}
        {!isDraft && app.updatedAt && (
          <Text className="ml-auto text-xs">
            {t('connectorApps.lastUpdated', { when: formatDate(new Date(app.updatedAt)) })}
          </Text>
        )}
      </div>
    </div>
  );
}
