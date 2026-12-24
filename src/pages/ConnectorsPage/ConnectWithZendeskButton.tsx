import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { localizedServerMessageOf, refusalReasonOf } from '@/lib/httpError';
import { useQueryClient } from '@tanstack/react-query';
import { useZendeskOauthStatus, useZendeskOauthStart } from '@/api/connectors/useZendeskOauth';
import { connectorInstancesQueryKey } from '@/api/connectors/useConnectorInstances';
import { isSafeSignedUrl } from '@/lib/isSafeSignedUrl';
import { Input } from '@/components/ui';
import { useOauthPopup } from './useOauthPopup';

interface ConnectWithZendeskButtonProps {
  orgId: string;
  /**
   * Called when the OAuth popup posts back a successful instance creation.
   * Parent should close the modal and refresh the connector instance list
   * (this component invalidates the React Query cache, but the parent owns
   * the dialog open-state). What it returns is shown as the error.
   */
  onConnected: (connectorInstanceId: string, subdomain: string) => string | void;
  /** The connection that the user signs in again for. svc then renews that one or nothing (svc-1037-01). */
  renews?: string;
}

type ZendeskOauthSuccess = { instanceId: string; subdomain: string };

/**
 * Regex matching a valid Zendesk subdomain segment: lowercase letters, digits,
 * and hyphens; max 63 chars; must not start or end with a hyphen.
 *
 * Mirrors the server-side validation in svc/src/connectors/zendesk/zendeskOauth.service.ts.
 */
const SUBDOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Renders the "Connect with Zendesk" affordance and orchestrates the popup
 * handshake. Hidden when the deployment hasn't configured ZENDESK_OAUTH_CLIENT_ID/
 * SECRET (the `/oauth/status` endpoint returns `{ configured: false }`).
 *
 * Adds a subdomain text input above the button — Zendesk's authorize endpoint
 * is per-tenant (`https://{subdomain}.zendesk.com/oauth/authorizations/new`),
 * so the user must supply their subdomain before the popup can be opened.
 *
 * The popup posts back via window.opener.postMessage(); we listen for it,
 * check event.origin against the expected svc origin, verify the payload
 * shape, and call onConnected on success.
 */
export function ConnectWithZendeskButton({ orgId, onConnected, renews }: ConnectWithZendeskButtonProps) {
  const { t } = useTranslation(['settings', 'common', 'errors']);
  const queryClient = useQueryClient();
  const { data: statusData, isLoading: statusLoading } = useZendeskOauthStatus(orgId);
  const startMutation = useZendeskOauthStart(orgId);
  const [subdomain, setSubdomain] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isSubdomainValid = SUBDOMAIN_RE.test(subdomain);
  const subdomainTouched = subdomain.length > 0;

  const handleSuccess = useCallback(
    (payload: ZendeskOauthSuccess) => {
      // Invalidate the instances list so the parent's React Query refetch
      // sees the new row. WEB-BUG-005: must match the real list query key.
      void queryClient.invalidateQueries({ queryKey: connectorInstancesQueryKey(orgId) });
      setError(onConnected(payload.instanceId, payload.subdomain) ?? null);
      setSubdomain('');
    },
    [orgId, onConnected, queryClient],
  );

  const handleError = useCallback(
    (message: string) => {
      setError(message || t('errors:unknown'));
    },
    [t],
  );

  const { openPopup } = useOauthPopup<ZendeskOauthSuccess>({
    messageType: 'zendesk-oauth',
    extractSuccess: (data) => {
      const d = data as { type: string; ok: boolean; instanceId?: unknown; subdomain?: unknown };
      if (typeof d.instanceId === 'string' && typeof d.subdomain === 'string') {
        return { instanceId: d.instanceId, subdomain: d.subdomain };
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
    if (!isSubdomainValid) return;
    setError(null);
    try {
      const { authorizeUrl } = await startMutation.mutateAsync({ subdomain, renews });
      // Defense-in-depth: validate the scheme before opening the URL.
      // A compromised or misconfigured svc returning javascript:/http:/data:
      // must not be opened in a new browsing context.
      // Audit ref: 2026-05-29-web-findings.md HIGH-1.
      if (!isSafeSignedUrl(authorizeUrl)) {
        setError(t('settings:connectors.form.zendesk.oauth.unsafeUrl'));
        return;
      }
      // Open a centered popup. If the browser blocks it, fall back to
      // opening in a new tab — the postMessage flow works either way.
      const popup = openPopup(authorizeUrl, 'kf-zendesk-oauth');
      if (!popup) {
        setError(t('settings:connectors.form.zendesk.oauth.popupBlocked'));
      }
    } catch (err: unknown) {
      setError(refusalReasonOf(err, t) ?? localizedServerMessageOf(err, t) ?? (err instanceof Error ? err.message : t('errors:unknown')));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label
          htmlFor="zendesk-subdomain"
          className="text-sm font-medium text-fg"
        >
          {t('settings:connectors.form.zendesk.oauth.subdomainLabel')}
        </label>
        <Input
          id="zendesk-subdomain"
          type="text"
          value={subdomain}
          onChange={(e) => setSubdomain(e.target.value.toLowerCase())}
          placeholder={t('settings:connectors.form.zendesk.oauth.subdomainPlaceholder')}
          data-testid="zendesk-subdomain-input"
          autoComplete="off"
          spellCheck={false}
          invalid={subdomainTouched && !isSubdomainValid}
        />
        <p className="text-[11px] text-muted-fg">
          {t('settings:connectors.form.zendesk.oauth.subdomainHelper')}
        </p>
        {subdomainTouched && !isSubdomainValid && (
          <p
            role="alert"
            className="text-xs text-destructive"
            data-testid="zendesk-subdomain-error"
          >
            {t('settings:connectors.form.zendesk.oauth.subdomainInvalid')}
          </p>
        )}
      </div>
      {/* eslint-disable-next-line no-restricted-syntax -- vendor brand button: Zendesk-spec colors + SVG logo must stay raw */}
      <button
        type="button"
        onClick={onClick}
        disabled={!isSubdomainValid || startMutation.isPending}
        className="inline-flex items-center justify-center gap-2 rounded-md bg-[#03363D] px-4 py-2 text-sm font-medium text-white hover:bg-[#024d56] disabled:opacity-50"
        data-testid="connect-with-zendesk-button"
      >
        {/* Zendesk wordmark "Z" icon (simplified, single-color). */}
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
          <path d="M256 0C114.6 0 0 114.6 0 256s114.6 256 256 256 256-114.6 256-256S397.4 0 256 0zm77.3 341.3H178.7l154.6-170.7H178.7v-42.7h154.6l-154.6 170.7h154.6v42.7z" fill="currentColor" />
        </svg>
        {startMutation.isPending
          ? t('settings:connectors.form.zendesk.oauth.connecting')
          : t('settings:connectors.form.zendesk.oauth.connectButton')}
      </button>
      {error && (
        <p role="alert" className="text-xs text-destructive" data-testid="connect-with-zendesk-error">
          {error}
        </p>
      )}
      <p className="text-[11px] text-muted-fg">
        {t('settings:connectors.form.zendesk.oauth.helpHint')}
      </p>
    </div>
  );
}
