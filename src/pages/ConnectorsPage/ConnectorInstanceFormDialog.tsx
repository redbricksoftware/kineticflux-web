import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConnectorInstanceRowDTO, CreateConnectorInstanceDTO, UpdateConnectorInstanceDTO } from '@/api/connectors';
import type { CatalogConnectorDTO } from '@/api/connectors';
import { ConnectorAuthTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSecretRefs } from '@/api/secret-refs/useSecretRefs';
import { ConnectorPickerStep } from './ConnectorPickerStep';
import { ConnectorReviewStep } from './ConnectorReviewStep';
import { S3CredentialsForm } from './S3CredentialsForm';
import { SftpCredentialsForm } from './SftpCredentialsForm';
import { SlackBotTokenCredentialsForm } from './SlackBotTokenCredentialsForm';
import { AdpCredentialsForm } from './AdpCredentialsForm';
import { ApiKeyCredentialsForm } from './ApiKeyCredentialsForm';
import { AzureBlobCredentialsForm } from './AzureBlobCredentialsForm';
import { SalesforceUserpassCredentialsForm } from './SalesforceUserpassCredentialsForm';
import { GoogleOAuth2CredentialsForm } from './GoogleOAuth2CredentialsForm';
import { GenericHttpCredentialsForm } from './GenericHttpCredentialsForm';

// generic_http uses vendor-based detection because it has multiple authTypes.
const GENERIC_HTTP_VENDOR = 'generic_http';

function isGenericHttp(connector: CatalogConnectorDTO | null): boolean {
  return connector?.vendor === GENERIC_HTTP_VENDOR;
}

function usesCredsJsonForm(connector: CatalogConnectorDTO | null): boolean {
  if (isGenericHttp(connector)) return true;
  const authType = connector?.authType;
  return (
    authType === ConnectorAuthTypeENUM.S3_ACCESS_KEY ||
    authType === ConnectorAuthTypeENUM.SFTP ||
    authType === ConnectorAuthTypeENUM.BOT_TOKEN ||
    authType === ConnectorAuthTypeENUM.MTLS_OAUTH2 ||
    authType === ConnectorAuthTypeENUM.API_KEY ||
    authType === ConnectorAuthTypeENUM.AZURE_BLOB_KEY ||
    authType === ConnectorAuthTypeENUM.SALESFORCE_USERPASS ||
    authType === ConnectorAuthTypeENUM.GOOGLE_OAUTH2
  );
}

type CreateStep = 'pick' | 'configure' | 'review';

interface ConnectorInstanceFormDialogProps {
  open: boolean;
  orgId: string;
  catalog: CatalogConnectorDTO[];
  editing?: ConnectorInstanceRowDTO | null;
  isSubmitting: boolean;
  onClose: () => void;
  onCreate: (dto: CreateConnectorInstanceDTO) => Promise<void>;
  onUpdate: (connectorInstanceId: string, dto: UpdateConnectorInstanceDTO) => Promise<void>;
}

export function ConnectorInstanceFormDialog({
  open,
  orgId,
  catalog,
  editing,
  isSubmitting,
  onClose,
  onCreate,
  onUpdate,
}: ConnectorInstanceFormDialogProps) {
  const { t } = useTranslation(['settings', 'common']);
  const isEdit = Boolean(editing);

  const [step, setStep] = useState<CreateStep>('pick');
  const [connectorId, setConnectorId] = useState('');
  const [name, setName] = useState('');
  const [secretRefId, setSecretRefId] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [credsJson, setCredsJson] = useState<Record<string, unknown>>({});
  // instanceAuthType is only used by generic_http (multi-auth-type vendor).
  // For other vendors it is left as the catalog connector's authType.
  const [instanceAuthType, setInstanceAuthType] = useState<ConnectorAuthTypeENUM>(
    ConnectorAuthTypeENUM.NONE,
  );
  const [error, setError] = useState('');

  const { data: secretRefs } = useSecretRefs(orgId);

  // React-blessed "reset state on prop change" pattern: compare to previous
  // signature during render, reset all field state in one shot if it changed.
  // Avoids the useEffect + setState anti-pattern flagged by react-hooks/set-state-in-effect.
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const sig = `${editing?.connectorInstanceId ?? 'new'}::${open ? 1 : 0}`;
  const [prevSig, setPrevSig] = useState(sig);
  if (prevSig !== sig) {
    setPrevSig(sig);
    setConnectorId(editing?.connectorId ?? '');
    setName(editing?.name ?? '');
    setSecretRefId(editing?.secretRefId ?? '');
    setEnabled(editing?.enabled ?? true);
    setCredsJson({});
    // Seed from the instance's persisted authType (nullable — falls back to NONE for generic_http).
    setInstanceAuthType(editing?.authType ?? ConnectorAuthTypeENUM.NONE);
    setStep(editing ? 'configure' : 'pick');
    setError('');
  }

  // Reset credsJson and instanceAuthType when the picker swaps to a different connector
  // type so we never carry S3 fields into a Slack payload (or vice-versa).
  const [credsForConnectorId, setCredsForConnectorId] = useState(connectorId);
  if (credsForConnectorId !== connectorId) {
    setCredsForConnectorId(connectorId);
    setCredsJson({});
    setInstanceAuthType(ConnectorAuthTypeENUM.NONE);
  }

  const selectedConnector = catalog.find((c) => c.connectorId === connectorId) ?? null;

  function handleClose() {
    setError('');
    onClose();
  }

  async function handleSubmit() {
    if (!name.trim()) {
      setError(t('settings:connectors.form.errorNameRequired'));
      return;
    }
    if (!isEdit && !connectorId) {
      setError(t('settings:connectors.form.errorTypeRequired'));
      return;
    }
    setError('');

    const usesCredsForm = usesCredsJsonForm(selectedConnector);
    const credsPayload = usesCredsForm && Object.keys(credsJson).length > 0 ? credsJson : undefined;
    // Include authType in the payload for generic_http so svc can persist the choice.
    const authTypePayload = isGenericHttp(selectedConnector) ? instanceAuthType : undefined;

    try {
      if (isEdit && editing) {
        const dto: UpdateConnectorInstanceDTO = {
          name: name.trim(),
          // credsForm vendors rotate via credsJson; legacy vendors keep using
          // the linked SecretRef.
          ...(usesCredsForm ? { credsJson: credsPayload } : { secretRefId: secretRefId || undefined }),
          ...(authTypePayload !== undefined ? { authType: authTypePayload } : {}),
          enabled,
        };
        await onUpdate(editing.connectorInstanceId, dto);
      } else {
        const dto: CreateConnectorInstanceDTO = {
          connectorId,
          name: name.trim(),
          ...(usesCredsForm
            ? { credsJson: credsPayload }
            : { secretRefId: secretRefId || undefined }),
          ...(authTypePayload !== undefined ? { authType: authTypePayload } : {}),
        };
        await onCreate(dto);
      }
      handleClose();
    } catch {
      setError(t('settings:connectors.form.errorSaveFailed'));
    }
  }

  const stepHeader = (() => {
    if (isEdit) return null;
    if (step === 'pick') return t('settings:connectors.form.step1of3');
    if (step === 'configure') return t('settings:connectors.form.step2of3');
    return t('settings:connectors.form.step3of3');
  })();

  const canAdvancePick = Boolean(connectorId);
  const canAdvanceConfigure = name.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="flex flex-col gap-0 p-0 overflow-hidden max-w-lg">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-4">
          <DialogTitle>
            {isEdit ? t('settings:connectors.form.editTitle') : t('settings:connectors.addConnector')}
          </DialogTitle>
          {stepHeader && <p className="mt-1 text-xs text-muted-fg">{stepHeader}</p>}
        </DialogHeader>

        <div data-testid="dialog-body" className="flex-1 overflow-y-auto px-6 py-4">
          {/* Edit mode renders the configure body directly. */}
          {isEdit && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label>{t('settings:connectors.form.typeLabel')}</Label>
                <p className="text-sm text-muted-fg">
                  {selectedConnector?.displayName ?? editing?.connectorDisplayName ?? '—'}
                </p>
              </div>
              <ConfigureBody
                connector={selectedConnector}
                name={name}
                onNameChange={setName}
                credsJson={credsJson}
                onCredsJsonChange={setCredsJson}
                instanceAuthType={instanceAuthType}
                onInstanceAuthTypeChange={setInstanceAuthType}
                secretRefId={secretRefId}
                onSecretRefIdChange={setSecretRefId}
                secretRefs={secretRefs}
                showEnabled
                enabled={enabled}
                onEnabledChange={setEnabled}
                isEdit
                orgId={orgId}
                onOauthConnected={onClose}
              />
            </div>
          )}

          {!isEdit && step === 'pick' && (
            <ConnectorPickerStep
              catalog={catalog}
              value={connectorId}
              onChange={setConnectorId}
            />
          )}

          {!isEdit && step === 'configure' && (
            <ConfigureBody
              connector={selectedConnector}
              name={name}
              onNameChange={setName}
              credsJson={credsJson}
              onCredsJsonChange={setCredsJson}
              instanceAuthType={instanceAuthType}
              onInstanceAuthTypeChange={setInstanceAuthType}
              secretRefId={secretRefId}
              onSecretRefIdChange={setSecretRefId}
              secretRefs={secretRefs}
              showEnabled={false}
              enabled
              onEnabledChange={() => undefined}
              isEdit={false}
              orgId={orgId}
              onOauthConnected={onClose}
            />
          )}

          {!isEdit && step === 'review' && selectedConnector && (
            <ConnectorReviewStep
              orgId={orgId}
              connector={selectedConnector}
              name={name}
              credsJson={usesCredsJsonForm(selectedConnector) ? credsJson : undefined}
            />
          )}

          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
        </div>

        <div
          data-testid="dialog-footer"
          className="shrink-0 border-t border-border px-6 py-3 flex justify-end gap-2"
        >
          <Button type="button" variant="outline" onClick={handleClose}>
            {t('common:actions.cancel')}
          </Button>

          {isEdit && (
            <Button type="button" onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? t('common:actions.saving') : t('settings:connectors.form.saveChanges')}
            </Button>
          )}

          {!isEdit && step === 'pick' && (
            <Button
              type="button"
              onClick={() => setStep('configure')}
              disabled={!canAdvancePick}
            >
              {t('common:actions.next')}
            </Button>
          )}

          {!isEdit && step === 'configure' && (
            <>
              <Button type="button" variant="outline" onClick={() => setStep('pick')}>
                {t('common:actions.back')}
              </Button>
              <Button
                type="button"
                onClick={() => setStep('review')}
                disabled={!canAdvanceConfigure}
              >
                {t('common:actions.next')}
              </Button>
            </>
          )}

          {!isEdit && step === 'review' && (
            <>
              <Button type="button" variant="outline" onClick={() => setStep('configure')}>
                {t('common:actions.back')}
              </Button>
              <Button type="button" onClick={handleSubmit} disabled={isSubmitting}>
                {isSubmitting ? t('common:actions.saving') : t('settings:connectors.form.createConnector')}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface ConfigureBodyProps {
  connector: CatalogConnectorDTO | null;
  name: string;
  onNameChange: (v: string) => void;
  credsJson: Record<string, unknown>;
  onCredsJsonChange: (v: Record<string, unknown>) => void;
  instanceAuthType: ConnectorAuthTypeENUM;
  onInstanceAuthTypeChange: (v: ConnectorAuthTypeENUM) => void;
  secretRefId: string;
  onSecretRefIdChange: (v: string) => void;
  secretRefs: ReadonlyArray<{ secretRefId: string; name: string }> | undefined;
  showEnabled: boolean;
  enabled: boolean;
  onEnabledChange: (v: boolean) => void;
  isEdit: boolean;
  /** Drives the optional "Connect with Slack" OAuth affordance on the Slack form. */
  orgId: string;
  onOauthConnected: () => void;
}

function ConfigureBody({
  connector,
  name,
  onNameChange,
  credsJson,
  onCredsJsonChange,
  instanceAuthType,
  onInstanceAuthTypeChange,
  secretRefId,
  onSecretRefIdChange,
  secretRefs,
  showEnabled,
  enabled,
  onEnabledChange,
  isEdit,
  orgId,
  onOauthConnected,
}: ConfigureBodyProps) {
  const { t } = useTranslation(['settings', 'common']);
  const useCredsForm = usesCredsJsonForm(connector);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="connector-name">{t('common:label.name')}</Label>
        <Input
          id="connector-name"
          placeholder={t('settings:connectors.form.namePlaceholder')}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          autoFocus
        />
      </div>

      {useCredsForm && isEdit && (
        <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-fg">
          {t('settings:connectors.form.editCredentialsHint')}
        </p>
      )}

      {/* generic_http — multi-auth-type vendor: renders before the single-authType arms */}
      {useCredsForm && isGenericHttp(connector) && (
        <GenericHttpCredentialsForm
          value={credsJson}
          authType={instanceAuthType}
          onChange={onCredsJsonChange}
          onAuthTypeChange={onInstanceAuthTypeChange}
        />
      )}

      {useCredsForm && !isGenericHttp(connector) && connector?.authType === ConnectorAuthTypeENUM.S3_ACCESS_KEY && (
        <S3CredentialsForm value={credsJson} onChange={onCredsJsonChange} />
      )}
      {useCredsForm && !isGenericHttp(connector) && connector?.authType === ConnectorAuthTypeENUM.SFTP && (
        <SftpCredentialsForm value={credsJson} onChange={onCredsJsonChange} />
      )}
      {useCredsForm && !isGenericHttp(connector) && connector?.authType === ConnectorAuthTypeENUM.BOT_TOKEN && (
        <SlackBotTokenCredentialsForm
          value={credsJson}
          onChange={onCredsJsonChange}
          orgId={!isEdit ? orgId : undefined}
          onOauthConnected={!isEdit ? onOauthConnected : undefined}
        />
      )}
      {useCredsForm && !isGenericHttp(connector) && connector?.authType === ConnectorAuthTypeENUM.MTLS_OAUTH2 && (
        <AdpCredentialsForm value={credsJson} onChange={onCredsJsonChange} />
      )}
      {useCredsForm && !isGenericHttp(connector) && connector?.authType === ConnectorAuthTypeENUM.API_KEY && (
        <ApiKeyCredentialsForm value={credsJson} onChange={onCredsJsonChange} />
      )}
      {useCredsForm && !isGenericHttp(connector) && connector?.authType === ConnectorAuthTypeENUM.AZURE_BLOB_KEY && (
        <AzureBlobCredentialsForm value={credsJson} onChange={onCredsJsonChange} />
      )}
      {useCredsForm && !isGenericHttp(connector) && connector?.authType === ConnectorAuthTypeENUM.SALESFORCE_USERPASS && (
        <SalesforceUserpassCredentialsForm value={credsJson} onChange={onCredsJsonChange} />
      )}
      {useCredsForm && !isGenericHttp(connector) && connector?.authType === ConnectorAuthTypeENUM.GOOGLE_OAUTH2 && (
        <GoogleOAuth2CredentialsForm
          value={credsJson}
          onChange={onCredsJsonChange}
          orgId={!isEdit ? orgId : undefined}
          onOauthConnected={!isEdit ? onOauthConnected : undefined}
        />
      )}

      {!useCredsForm && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="connector-secret">{t('settings:connectors.form.secretLabel')}</Label>
          <select
            id="connector-secret"
            value={secretRefId}
            onChange={(e) => onSecretRefIdChange(e.target.value)}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">{t('settings:connectors.form.secretNone')}</option>
            {secretRefs?.map((s) => (
              <option key={s.secretRefId} value={s.secretRefId}>
                {s.name}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-fg">{t('settings:connectors.form.secretHint')}</p>
        </div>
      )}

      {showEnabled && (
        <div className="flex items-center gap-3">
          <input
            type="checkbox"
            id="connector-enabled"
            checked={enabled}
            onChange={(e) => onEnabledChange(e.target.checked)}
            className="h-4 w-4 rounded border-input accent-primary"
          />
          <Label htmlFor="connector-enabled">{t('common:status.enabled')}</Label>
        </div>
      )}
    </div>
  );
}

