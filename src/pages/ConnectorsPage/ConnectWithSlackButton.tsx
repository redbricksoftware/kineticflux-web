import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { localizedServerMessageOf, refusalReasonOf } from '@/lib/httpError';
import { useQueryClient } from '@tanstack/react-query';
import { useSlackOauthStatus, useStartSlackOauth } from '@/api/connectors/useSlackOauth';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { isSafeSignedUrl } from '@/lib/isSafeSignedUrl';
import { useOauthPopup } from './useOauthPopup';

interface ConnectWithSlackButtonProps {
  orgId: string;
  /**
   * Called when the OAuth popup posts back a successful instance creation.
   * Parent should close the modal and refresh the connector instance list
   * (this component invalidates the React Query cache, but the parent owns
   * the dialog open-state). What it returns is shown as the error.
   */
  onConnected: (connectorInstanceId: string, workspaceName: string) => string | void;
  /** The connection that the user signs in again for. svc then renews that one or nothing (svc-1037-01). */
  renews?: string;
}

type SlackOauthSuccess = { instanceId: string; workspaceName: string };

/**
 * Renders the "Connect with Slack" affordance and orchestrates the popup
 * handshake. Hidden when the deployment hasn't configured SLACK_CLIENT_ID/
 * SECRET (the `/oauth/status` endpoint returns `{ configured: false }`).
 *
 * The popup posts back via window.opener.postMessage(); we listen for it,
 * check event.origin against the expected svc origin, verify the payload
 * shape, and call onConnected on success.
 */
export function ConnectWithSlackButton({ orgId, onConnected, renews }: ConnectWithSlackButtonProps) {
  const { t } = useTranslation(['settings', 'common', 'errors']);
  const queryClient = useQueryClient();
  const { data: statusData, isLoading: statusLoading } = useSlackOauthStatus(orgId);
  const startMutation = useStartSlackOauth(orgId);
  const [error, setError] = useState<string | null>(null);

  const handleSuccess = useCallback(
    (payload: SlackOauthSuccess) => {
      // Invalidate the instances list so the parent's React Query refetch
      // sees the new row. WEB-BUG-005: must match the real list query key.
      void queryClient.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
      setError(onConnected(payload.instanceId, payload.workspaceName) ?? null);
    },
    [orgId, onConnected, queryClient],
  );

  const handleError = useCallback(
    (message: string) => {
      setError(message || t('errors:unknown'));
    },
    [t],
  );

  const { openPopup } = useOauthPopup<SlackOauthSuccess>({
    messageType: 'slack-oauth',
    extractSuccess: (data) => {
      const d = data as { type: string; ok: boolean; instanceId?: unknown; workspaceName?: unknown };
      if (typeof d.instanceId === 'string' && typeof d.workspaceName === 'string') {
        return { instanceId: d.instanceId, workspaceName: d.workspaceName };
      }
      return null;
    },
    onSuccess: handleSuccess,
    onError: handleError,
    canceledMessage: t('settings:connectors.oauth.canceled'),
  });

  if (statusLoading || !statusData?.configured) {
    return null;
  }

  async function onClick() {
    setError(null);
    try {
      const { authorizeUrl } = await startMutation.mutateAsync(renews);
      // Defense-in-depth: validate the scheme before opening the URL.
      // A compromised or misconfigured svc returning javascript:/http:/data:
      // must not be opened in a new browsing context.
      // Audit ref: 2026-05-29-web-findings.md HIGH-1.
      if (!isSafeSignedUrl(authorizeUrl)) {
        setError(t('settings:connectors.form.slack.oauth.unsafeUrl'));
        return;
      }
      // Open a centered popup. If the browser blocks it, fall back to
      // opening in a new tab — the postMessage flow works either way.
      const popup = openPopup(authorizeUrl, 'kf-slack-oauth');
      if (!popup) {
        setError(t('settings:connectors.form.slack.oauth.popupBlocked'));
      }
    } catch (err: unknown) {
      setError(refusalReasonOf(err, t) ?? localizedServerMessageOf(err, t) ?? (err instanceof Error ? err.message : t('errors:unknown')));
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {/* eslint-disable-next-line no-restricted-syntax -- vendor brand button: Slack-spec colors + SVG logo must stay raw */}
      <button
        type="button"
        onClick={onClick}
        disabled={startMutation.isPending}
        className="inline-flex items-center justify-center gap-2 rounded-md bg-[#4A154B] px-4 py-2 text-sm font-medium text-white hover:bg-[#611f64] disabled:opacity-50"
        data-testid="connect-with-slack-button"
      >
        {/* Inline brand-mark SVG; matches Slack's "Add to Slack" button assets. */}
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 122.8 122.8" xmlns="http://www.w3.org/2000/svg">
          <path d="M25.8 77.6c0 7.1-5.8 12.9-12.9 12.9S0 84.7 0 77.6s5.8-12.9 12.9-12.9h12.9zm6.5 0c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9v32.3c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9z" fill="#E01E5A" />
          <path d="M45.2 25.8c-7.1 0-12.9-5.8-12.9-12.9S38.1 0 45.2 0s12.9 5.8 12.9 12.9v12.9zm0 6.5c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H12.9C5.8 58.1 0 52.3 0 45.2s5.8-12.9 12.9-12.9z" fill="#36C5F0" />
          <path d="M97 45.2c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9-5.8 12.9-12.9 12.9H97zm-6.5 0c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V12.9C64.7 5.8 70.5 0 77.6 0s12.9 5.8 12.9 12.9z" fill="#2EB67D" />
          <path d="M77.6 97c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9-12.9-5.8-12.9-12.9V97zm0-6.5c-7.1 0-12.9-5.8-12.9-12.9s5.8-12.9 12.9-12.9h32.3c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9z" fill="#ECB22E" />
        </svg>
        {startMutation.isPending ? t('settings:connectors.form.slack.oauth.connecting') : t('settings:connectors.form.slack.oauth.connectButton')}
      </button>
      {error && (
        <p role="alert" className="text-xs text-destructive" data-testid="connect-with-slack-error">
          {error}
        </p>
      )}
      <p className="text-[11px] text-muted-fg">
        {t('settings:connectors.form.slack.oauth.helpHint')}
      </p>
    </div>
  );
}
