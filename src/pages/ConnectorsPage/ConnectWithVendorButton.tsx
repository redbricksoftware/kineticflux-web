import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { localizedServerMessageOf, refusalReasonOf } from '@/lib/httpError';
import { useQueryClient } from '@tanstack/react-query';
import { SIGN_IN_VENDORS, useStartVendorOauth, useVendorOauthStatus, type SignInVendor } from '@/api/connectors/useVendorOauth';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { CompactDescription, CompactField, CompactLabel, Input, PrimaryButton, Select } from '@/components/ui';
import { isSafeSignedUrl } from '@/lib/isSafeSignedUrl';
import { useOneAtATime } from '@/lib/useOneAtATime';
import { SIGN_IN_ENTRIES, type SignInEntry } from './signInEntry';
import { useOauthPopup } from './useOauthPopup';

interface ConnectWithVendorButtonProps {
  vendor: SignInVendor;
  orgId: string;
  /** The connection exists now: the parent closes its dialog. What it returns is shown as the error. */
  onConnected: (connectorInstanceId: string) => string | void;
  /** What a connection that signs in again has in its form: the entry starts with it. */
  known?: Readonly<Record<string, string>>;
  /** The connection that the user signs in again for. svc then renews that one or nothing (svc-1037-01). */
  renews?: string;
}

type VendorOauthSuccess = { instanceId: string };

/**
 * Signs in at a vendor in a popup (runner-060-03, runner-104-03). Not there on a deployment without an app at the vendor.
 */
export function ConnectWithVendorButton({ vendor, orgId, onConnected, known, renews }: ConnectWithVendorButtonProps) {
  const entry = SIGN_IN_ENTRIES[vendor];
  const [typed, setTyped] = useState<string>();
  const text = typed ?? (entry && known?.[entry.key]) ?? '';
  const value = entry?.read(text);
  const name = SIGN_IN_VENDORS[vendor];
  const { t } = useTranslation(['settings', 'common', 'errors']);
  const queryClient = useQueryClient();
  const { data: statusData, isLoading: statusLoading } = useVendorOauthStatus(vendor, orgId);
  const startMutation = useStartVendorOauth(vendor, orgId);
  const oneAtATime = useOneAtATime();
  const [error, setError] = useState<string | null>(null);

  const handleSuccess = useCallback(
    (payload: VendorOauthSuccess) => {
      void queryClient.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
      setError(onConnected(payload.instanceId) ?? null);
    },
    [orgId, onConnected, queryClient],
  );

  const handleError = useCallback(
    (message: string) => {
      setError(message || t('errors:unknown'));
    },
    [t],
  );

  const { openPopup } = useOauthPopup<VendorOauthSuccess>({
    messageType: `${vendor}-oauth`,
    extractSuccess: (data) => {
      const { instanceId } = data as { instanceId?: unknown };
      return typeof instanceId === 'string' ? { instanceId } : null;
    },
    onSuccess: handleSuccess,
    onError: handleError,
    canceledMessage: t('settings:connectors.oauth.canceled'),
  });

  if (statusLoading || !statusData?.configured) {
    return null;
  }

  async function start() {
    setError(null);
    try {
      const { authorizeUrl } = await startMutation.mutateAsync(entry || renews ? { ...(entry && value !== undefined && { [entry.key]: value }), ...(renews && { connectorInstanceId: renews }) } : undefined);
      if (!isSafeSignedUrl(authorizeUrl)) {
        setError(t('settings:connectors.form.signIn.unsafeUrl'));
        return;
      }
      const popup = openPopup(authorizeUrl, `kf-${vendor}-oauth`);
      if (!popup) {
        setError(t('settings:connectors.form.signIn.popupBlocked', { name }));
      }
    } catch (err: unknown) {
      setError(refusalReasonOf(err, t) ?? localizedServerMessageOf(err, t) ?? (err instanceof Error ? err.message : t('errors:unknown')));
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {entry && <EntryField vendor={vendor} entry={entry} text={text} invalid={text !== '' && value === undefined} onChange={setTyped} />}
      <PrimaryButton type="button" onClick={() => oneAtATime((done) => void start().finally(done))} disabled={startMutation.isPending || (entry !== undefined && value === undefined)} data-testid={`connect-with-${vendor}-button`}>
        {startMutation.isPending ? t('settings:connectors.form.signIn.connecting', { name }) : t('settings:connectors.form.signIn.connectButton', { name })}
      </PrimaryButton>
      {error && (
        <p role="alert" className="text-xs text-destructive" data-testid={`connect-with-${vendor}-error`}>
          {error}
        </p>
      )}
      <p className="text-[11px] text-muted-fg">
        {t([`settings:connectors.form.signIn.helpHint.${vendor}`, 'settings:connectors.form.signIn.helpHint.other'], { name })}
      </p>
    </div>
  );
}

function EntryField({ vendor, entry, text, invalid, onChange }: { vendor: SignInVendor; entry: SignInEntry; text: string; invalid: boolean; onChange: (text: string) => void }) {
  const { t } = useTranslation('settings');
  const texts = `connectors.form.signIn.entry.${vendor}`;
  return (
    <CompactField>
      <CompactLabel className="text-sm font-medium text-fg">{t(`${texts}.label`)}</CompactLabel>
      {entry.choices ? (
        <Select value={text} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t('connectors.form.signIn.entry.choose')}</option>
          {entry.choices.map((choice) => <option key={choice} value={choice}>{t(`${texts}.choices.${choice}`)}</option>)}
        </Select>
      ) : (
        <Input type="text" value={text} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} invalid={invalid} />
      )}
      <CompactDescription role={invalid ? 'alert' : undefined} className={invalid ? 'text-xs text-destructive' : 'text-[11px] text-muted-fg'}>
        {t(invalid ? `${texts}.invalid` : `${texts}.help`)}
      </CompactDescription>
    </CompactField>
  );
}
