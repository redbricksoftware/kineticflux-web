import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { useQueryClient } from '@tanstack/react-query';
import { useDocusignOauthStatus, useStartDocusignOauth } from '@/api/connectors/useDocusignOauth';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { PrimaryButton } from '@/components/ui';
import { isSafeSignedUrl } from '@/lib/isSafeSignedUrl';
import { useOneAtATime } from '@/lib/useOneAtATime';
import { useOauthPopup } from './useOauthPopup';

interface ConnectWithDocusignButtonProps {
  orgId: string;
  /** The connection exists now: the parent closes its dialog. */
  onConnected: (connectorInstanceId: string) => void;
}

type DocusignOauthSuccess = { instanceId: string };

/**
 * Signs in at DocuSign in a popup. svc renews the token of such a connection; a pasted one ends after
 * some hours (runner-060-03). Not there on a deployment without an app at DocuSign.
 */
export function ConnectWithDocusignButton({ orgId, onConnected }: ConnectWithDocusignButtonProps) {
  const { t } = useTranslation(['settings', 'common', 'errors']);
  const queryClient = useQueryClient();
  const { data: statusData, isLoading: statusLoading } = useDocusignOauthStatus(orgId);
  const startMutation = useStartDocusignOauth(orgId);
  const oneAtATime = useOneAtATime();
  const [error, setError] = useState<string | null>(null);

  const handleSuccess = useCallback(
    (payload: DocusignOauthSuccess) => {
      void queryClient.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
      onConnected(payload.instanceId);
      setError(null);
    },
    [orgId, onConnected, queryClient],
  );

  const handleError = useCallback(
    (message: string) => {
      setError(message || t('errors:unknown'));
    },
    [t],
  );

  const { openPopup } = useOauthPopup<DocusignOauthSuccess>({
    messageType: 'docusign-oauth',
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
      const { authorizeUrl } = await startMutation.mutateAsync();
      if (!isSafeSignedUrl(authorizeUrl)) {
        setError(t('settings:connectors.form.docusign.oauth.unsafeUrl'));
        return;
      }
      const popup = openPopup(authorizeUrl, 'kf-docusign-oauth');
      if (!popup) {
        setError(t('settings:connectors.form.docusign.oauth.popupBlocked'));
      }
    } catch (err: unknown) {
      setError(refusalReasonOf(err, t) ?? (err instanceof Error ? err.message : t('errors:unknown')));
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <PrimaryButton type="button" onClick={() => oneAtATime((done) => void start().finally(done))} disabled={startMutation.isPending} data-testid="connect-with-docusign-button">
        {startMutation.isPending ? t('settings:connectors.form.docusign.oauth.connecting') : t('settings:connectors.form.docusign.oauth.connectButton')}
      </PrimaryButton>
      {error && (
        <p role="alert" className="text-xs text-destructive" data-testid="connect-with-docusign-error">
          {error}
        </p>
      )}
      <p className="text-[11px] text-muted-fg">
        {t('settings:connectors.form.docusign.oauth.helpHint')}
      </p>
    </div>
  );
}
