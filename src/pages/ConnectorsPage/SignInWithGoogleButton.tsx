import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { localizedServerMessageOf, refusalReasonOf } from '@/lib/httpError';
import { useQueryClient } from '@tanstack/react-query';
import { useGoogleOauthStatus, useStartGoogleOauth } from '@/api/connectors/useGoogleOauth';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { isSafeSignedUrl } from '@/lib/isSafeSignedUrl';
import { useOauthPopup } from './useOauthPopup';

interface SignInWithGoogleButtonProps {
  orgId: string;
  /**
   * Called when the OAuth popup posts back a successful instance creation.
   * Parent should close the modal and refresh the connector instance list
   * (this component invalidates the React Query cache, but the parent owns
   * the dialog open-state). What it returns is shown as the error.
   */
  onConnected: (connectorInstanceId: string, accountEmail: string) => string | void;
  /** The connection that the user signs in again for. svc then renews that one or nothing (svc-1037-01). */
  renews?: string;
}

type GoogleOauthSuccess = { instanceId: string; accountEmail: string };

/**
 * Renders the "Sign in with Google" affordance and orchestrates the popup
 * handshake. Hidden when the deployment hasn't configured GOOGLE_CLIENT_ID/
 * SECRET (the `/oauth/status` endpoint returns `{ configured: false }`) — in
 * that case the parent form falls back to the BYO 3-field JSON-paste input.
 *
 * The popup posts back via window.opener.postMessage(); we listen for it,
 * check event.origin against the expected svc origin, verify the payload
 * shape, and call onConnected on success.
 */
export function SignInWithGoogleButton({ orgId, onConnected, renews }: SignInWithGoogleButtonProps) {
  const { t } = useTranslation(['settings', 'common', 'errors']);
  const queryClient = useQueryClient();
  const { data: statusData, isLoading: statusLoading } = useGoogleOauthStatus(orgId);
  const startMutation = useStartGoogleOauth(orgId);
  const [error, setError] = useState<string | null>(null);

  const handleSuccess = useCallback(
    (payload: GoogleOauthSuccess) => {
      // WEB-BUG-005: must match the real list query key.
      void queryClient.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
      setError(onConnected(payload.instanceId, payload.accountEmail) ?? null);
    },
    [orgId, onConnected, queryClient],
  );

  const handleError = useCallback(
    (message: string) => {
      setError(message || t('errors:unknown'));
    },
    [t],
  );

  const { openPopup } = useOauthPopup<GoogleOauthSuccess>({
    messageType: 'google-oauth',
    extractSuccess: (data) => {
      const d = data as { type: string; ok: boolean; instanceId?: unknown; accountEmail?: unknown };
      if (typeof d.instanceId === 'string' && typeof d.accountEmail === 'string') {
        return { instanceId: d.instanceId, accountEmail: d.accountEmail };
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
        setError(t('settings:connectors.form.google.oauth.unsafeUrl'));
        return;
      }
      const popup = openPopup(authorizeUrl, 'kf-google-oauth');
      if (!popup) {
        setError(t('settings:connectors.form.google.oauth.popupBlocked'));
      }
    } catch (err: unknown) {
      setError(refusalReasonOf(err, t) ?? localizedServerMessageOf(err, t) ?? (err instanceof Error ? err.message : t('errors:unknown')));
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {/* eslint-disable-next-line no-restricted-syntax -- vendor brand button: Google-spec multi-color logo + white bg must stay raw */}
      <button
        type="button"
        onClick={onClick}
        disabled={startMutation.isPending}
        className="inline-flex items-center justify-center gap-3 rounded-md border border-input bg-white px-4 py-2 text-sm font-medium text-[#1f1f1f] hover:bg-gray-50 disabled:opacity-50"
        data-testid="sign-in-with-google-button"
      >
        {/* Google G — official "G" logo SVG (multi-color). */}
        <svg aria-hidden="true" width={18} height={18} viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
          <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4" />
          <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853" />
          <path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05" />
          <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335" />
        </svg>
        {startMutation.isPending ? t('settings:connectors.form.google.oauth.connecting') : t('settings:connectors.form.google.oauth.connectButton')}
      </button>
      {error && (
        <p role="alert" className="text-xs text-destructive" data-testid="sign-in-with-google-error">
          {error}
        </p>
      )}
      <p className="text-[11px] text-muted-fg">
        {t('settings:connectors.form.google.oauth.helpHint')}
      </p>
    </div>
  );
}
