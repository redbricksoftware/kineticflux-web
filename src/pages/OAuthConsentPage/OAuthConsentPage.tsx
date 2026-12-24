import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { messageFor } from '@/lib/httpError';
import { RefreshCw } from 'lucide-react';
import {
  Heading,
  Text,
  Badge,
  Code,
  DescriptionList,
  DescriptionTerm,
  DescriptionDetails,
  PrimaryButton,
  SecondaryButton,
  Banner,
  ErrorState,
} from '@/components/ui';
import {
  useConsentRequest,
  useApproveConsentRequest,
  useDenyConsentRequest,
} from '@/api/oauth/useConsentRequest';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { isElevationCanceled } from '@/api/queryClient';
import { isSafeOAuthRedirectUri } from '@/lib/isSafeSignedUrl';
import { destinationOf } from './destination';

function safeRedirect(url: string): void {
  if (isSafeOAuthRedirectUri(url)) {
    window.location.assign(url);
  }
}

/**
 * Small icon+label loading indicator, reused for both the initial fetch and
 * the auto-approve "redirecting…" state — matches the RunInProgressState
 * spinner pattern rather than the plain-text app-wide LoadingState (this
 * page wants a visible in-flight cue, not just a route-transition fallback).
 */
function Spinner({ label }: { label: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 p-8 text-center">
      <RefreshCw className="h-6 w-6 animate-spin text-muted-fg" aria-hidden />
      <Text>{label}</Text>
    </div>
  );
}

/**
 * OAuth 2.1 consent screen (MCP program C, Task 14). Reached from an
 * authorization-server-issued link carrying a one-time `ticket` query param;
 * the ticket resolves (via svc Task 10's REST surface) to the client/org/
 * server/scope details a signed-in user is being asked to approve.
 */
export function OAuthConsentPage() {
  const { t } = useTranslation('oauth-consent');
  const [params] = useSearchParams();
  const ticket = params.get('ticket') ?? '';

  const { data, isLoading, isError } = useConsentRequest(ticket);
  const approveMutation = useApproveConsentRequest(ticket);
  const denyMutation = useDenyConsentRequest(ticket);

  // Until this is known, a write would go without the reason that svc asks for.
  const { isLoading: isImpersonationUnknown } = useImpersonationCurrent();

  const redirectHost = data?.redirectHost;
  const destination = redirectHost === undefined ? undefined : destinationOf(redirectHost);
  const isRefused = destination === 'refused';

  // Fire the approval exactly once when the server marks the request
  // auto-approvable — no click required. The ref guard survives React 19
  // Strict Mode's dev double-invoke (mirrors CostEstimateModal's fire-once).
  const autoFired = useRef(false);
  useEffect(() => {
    if (!data?.autoApprovable || isRefused || isImpersonationUnknown) return;
    if (autoFired.current) return;
    autoFired.current = true;
    approveMutation.mutate(undefined, {
      onSuccess: (result) => safeRedirect(result.redirectTo),
    });
  }, [data?.autoApprovable, isRefused, isImpersonationUnknown, approveMutation]);

  const handleApprove = () => {
    denyMutation.reset();
    approveMutation.mutate(undefined, {
      onSuccess: (result) => safeRedirect(result.redirectTo),
    });
  };
  const handleDeny = () => {
    denyMutation.mutate(undefined, {
      onSuccess: (result) => safeRedirect(result.redirectTo),
    });
  };

  const isBusy = approveMutation.isPending || denyMutation.isPending;

  // The auto-approve attempt (fired by the effect above) can fail — transient
  // 500, network blip, the ticket getting consumed by a concurrent request,
  // etc. Without this, `data.autoApprovable` stays true forever and the
  // redirecting spinner below never breaks: a dead end in a security-
  // sensitive flow. On failure, fall through to the normal card so the user
  // gets a visible error plus working Approve/Deny buttons instead of being
  // stranded (review finding, program C Task 14).
  const autoApproveFailed = data?.autoApprovable === true && approveMutation.isError;

  const failure = denyMutation.error ?? (autoApproveFailed ? null : approveMutation.error);
  const refusal = isElevationCanceled(failure) ? null : failure;

  let content: ReactNode;
  if (isLoading) {
    content = <Spinner label={t('loading')} />;
  } else if (isError || !data) {
    // Covers the 404 (expired/invalid ticket) case and any other fetch
    // failure — none of them leave the user with an actionable request.
    content = <ErrorState title={t('expired.title')} description={t('expired.description')} />;
  } else if (isRefused) {
    // No buttons: Deny would open the address as well.
    content = <ErrorState title={t('refused.title')} description={t('refused.description', { host: redirectHost })} />;
  } else if (data.autoApprovable && !autoApproveFailed) {
    content = <Spinner label={t('redirecting')} />;
  } else {
    content = (
      <>
        <Heading className="mb-1 text-center text-base font-semibold">{t('title')}</Heading>
        <Text className="mb-5 text-center text-sm">
          {t('subtitle', { clientName: data.clientName, organizationName: data.organizationName })}
        </Text>
        {data.clientVerified === false && (
          <div className="mb-4">
            <Banner intent="warning" title={t('unverified.title')}>
              {destination === 'app' && t('unverified.descriptionLocal')}
              {destination === 'scheme' && t('unverified.descriptionScheme', { host: redirectHost })}
              {(destination === 'web' || destination === undefined) && t('unverified.description', { host: redirectHost ?? data.clientName })}
            </Banner>
          </div>
        )}
        <DescriptionList>
          <DescriptionTerm>{t('field.client')}</DescriptionTerm>
          <DescriptionDetails>{data.clientName}</DescriptionDetails>
          {redirectHost !== undefined && (
            <>
              <DescriptionTerm>{t('field.redirectHost')}</DescriptionTerm>
              <DescriptionDetails>
                {destination === 'app' && <>{t('localApp')} </>}
                <Code className="break-all">{redirectHost}</Code>
              </DescriptionDetails>
            </>
          )}
          <DescriptionTerm>{t('field.organization')}</DescriptionTerm>
          <DescriptionDetails>{data.organizationName}</DescriptionDetails>
          <DescriptionTerm>{t('field.server')}</DescriptionTerm>
          <DescriptionDetails>
            {data.serverName} <Code>{data.serverSlug}</Code>
          </DescriptionDetails>
          <DescriptionTerm>{t('field.scopes')}</DescriptionTerm>
          <DescriptionDetails>
            {data.scopes.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {data.scopes.map((scope) => (
                  <Badge key={scope}>{scope}</Badge>
                ))}
              </div>
            ) : (
              t('noScopes')
            )}
          </DescriptionDetails>
        </DescriptionList>
        {autoApproveFailed && !denyMutation.error && (
          <div className="mt-4">
            <Banner intent="danger" title={t('autoApproveFailed.title')}>
              {t('autoApproveFailed.description')}
            </Banner>
          </div>
        )}
        {/* This page is outside the app shell, so an alert would not be seen here. */}
        {!isBusy && refusal != null && (
          <div className="mt-4" role="alert">
            <Banner intent="danger">{messageFor(refusal, t)}</Banner>
          </div>
        )}
        {!data.eligible && (
          <div className="mt-4">
            <Banner intent="warning" title={t('ineligible.title')}>
              {t('ineligible.description')}
            </Banner>
          </div>
        )}
        {isImpersonationUnknown && !isBusy && (
          <p role="status" className="mt-4 text-sm text-muted-fg">{t('checkingImpersonation')}</p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <SecondaryButton onClick={handleDeny} disabled={isBusy || isImpersonationUnknown}>
            {denyMutation.isPending ? t('denying') : t('deny')}
          </SecondaryButton>
          {data.eligible && (
            <PrimaryButton onClick={handleApprove} disabled={isBusy || isImpersonationUnknown}>
              {approveMutation.isPending ? t('approving') : t('approve')}
            </PrimaryButton>
          )}
        </div>
      </>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted">
      {/* A stranger chose the names and addresses: a long one breaks, so that its end is on the screen too. */}
      <div className="w-full max-w-md wrap-anywhere rounded-lg border border-border bg-bg p-6 shadow-sm">{content}</div>
    </div>
  );
}
