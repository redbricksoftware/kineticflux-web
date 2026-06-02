import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useGoogleOauthStatus, useStartGoogleOauth } from '@/api/connectors/useGoogleOauth';
import { isSafeSignedUrl } from '@/lib/isSafeSignedUrl';
import { getOauthExpectedOrigin } from './oauthExpectedOrigin';

interface SignInWithGoogleButtonProps {
  orgId: string;
  /**
   * Called when the OAuth popup posts back a successful instance creation.
   * Parent should close the modal and refresh the connector instance list
   * (this component invalidates the React Query cache, but the parent owns
   * the dialog open-state).
   */
  onConnected: (connectorInstanceId: string, accountEmail: string) => void;
}

type GoogleOauthMessage =
  | { type: 'google-oauth'; ok: true; instanceId: string; accountEmail: string }
  | { type: 'google-oauth'; ok: false; message: string };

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
export function SignInWithGoogleButton({ orgId, onConnected }: SignInWithGoogleButtonProps) {
  const { t } = useTranslation(['settings', 'common']);
  const queryClient = useQueryClient();
  const { data: statusData, isLoading: statusLoading } = useGoogleOauthStatus(orgId);
  const startMutation = useStartGoogleOauth(orgId);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);

  useEffect(() => {
    const expectedOrigin = getOauthExpectedOrigin();
    function onMessage(event: MessageEvent) {
      // Defense-in-depth: svc's callback page uses targetOrigin=WEB_ORIGIN so
      // only us should ever receive it, but a misconfigured svc (or a
      // fabricated message from another opener) could still land here. Drop
      // anything whose sender origin isn't the svc we know.
      if (event.origin !== expectedOrigin) return;
      const data = event.data as GoogleOauthMessage | undefined;
      if (!data || data.type !== 'google-oauth') return;
      if (data.ok && typeof data.instanceId === 'string' && typeof data.accountEmail === 'string') {
        void queryClient.invalidateQueries({ queryKey: ['connector-instances', orgId] });
        onConnected(data.instanceId, data.accountEmail);
        setError(null);
      } else if (!data.ok) {
        setError(data.message ?? t('common:errors.unknown'));
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [orgId, onConnected, queryClient, t]);

  if (statusLoading || !statusData?.configured) {
    return null;
  }

  async function onClick() {
    setError(null);
    try {
      const { authorizeUrl } = await startMutation.mutateAsync();
      // Defense-in-depth: validate the scheme before opening the URL.
      // A compromised or misconfigured svc returning javascript:/http:/data:
      // must not be opened in a new browsing context.
      // Audit ref: 2026-05-29-web-findings.md HIGH-1.
      if (!isSafeSignedUrl(authorizeUrl)) {
        setError(t('settings:connectors.form.google.oauth.unsafeUrl'));
        return;
      }
      const w = 600;
      const h = 720;
      const left = window.screenX + (window.outerWidth - w) / 2;
      const top = window.screenY + (window.outerHeight - h) / 2;
      const popup = window.open(authorizeUrl, 'kf-google-oauth', `width=${w},height=${h},left=${left},top=${top}`);
      popupRef.current = popup;
      if (!popup) {
        setError(t('settings:connectors.form.google.oauth.popupBlocked'));
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : t('common:errors.unknown');
      setError(message);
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
