import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { authClient, useAuthStore } from '@/auth/authStore';
import { decodeAccessToken } from '@/auth/jwt';
import { loadPage } from '@/auth/loadPage';
import { rememberSignIn, signInOf } from '@/auth/lastSignIn';
import { clearCachedElevationReason } from '@/auth/impersonation/elevationCache';
import { tellOtherTabs } from '@/auth/sessionChannel';
import { forgetSignedInTabStorage } from '@/lib/signedInTabStorage';
import { httpStatusOf } from '@/lib/httpError';
import { MUTE_KEY } from '@/stores/errorConsoleStore';
import { useActiveOrgStore } from '@/stores/activeOrgStore';
import { useAlertStore } from '@/stores/alertStore';
import { formatDateOnly } from '@/i18n/formatters';
import { useTheme } from '@/hooks/useTheme';
import {
  acceptInvitation,
  acceptNewInvitation,
  previewInvitation,
} from '@/api/invitations/publicInvitations';
import type { InvitationPreviewResponse } from '@/api/invitations/types';
import {
  Banner,
  Field,
  Input,
  Label,
  LoadingState,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import {
  PasswordStrengthField,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MIN_SCORE,
} from '@/components/ui/PasswordStrengthField';

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

const KNOWN_ERROR_CODES = new Set([
  'ACCOUNT_CLOSED',
  'INVITATION_EMAIL_MISMATCH',
  'INVITATION_INVALID',
  'INVITATION_EXPIRED',
  'INVITATION_USED',
  'ALREADY_MEMBER',
  'FIRST_OWNER_HAS_STAFF_PASSWORD',
  'ACCOUNT_EXISTS',
  'IMPERSONATION_NOT_ALLOWED',
]);

function serverCodeOf(err: unknown): string | null {
  const code = (err as { response?: { data?: { code?: unknown } } } | null)?.response?.data?.code;
  return typeof code === 'string' && KNOWN_ERROR_CODES.has(code) ? code : null;
}

export function AcceptInvitationPage() {
  useTheme();
  const { t } = useTranslation(['auth', 'admin', 'common']);
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const pushAlert = useAlertStore((s) => s.push);
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const applySession = useAuthStore((s) => s.applySession);
  const refreshAccessToken = useAuthStore((s) => s.refreshAccessToken);
  const setExplicitOrgId = useActiveOrgStore((s) => s.setExplicitOrgId);

  // Token lives in React memory only — stripped from the address bar immediately.
  const [token, setToken] = useState<string>(() => {
    const fromHash = new URLSearchParams(location.hash.slice(1)).get('token');
    const fromQuery = new URLSearchParams(location.search).get('token');
    return (fromHash ?? fromQuery ?? '').trim();
  });
  const strippedRef = useRef(false);

  useEffect(() => {
    if (strippedRef.current) return;
    if (location.hash.includes('token=') || location.search.includes('token=')) {
      strippedRef.current = true;
      window.history.replaceState(null, '', '/invite');
    }
  }, [location.hash, location.search]);

  const [preview, setPreview] = useState<InvitationPreviewResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Existing-account inline sign-in fields
  const [signInPassword, setSignInPassword] = useState('');

  // New-account fields
  const [name, setName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwTooWeak, setPwTooWeak] = useState(false);

  const loading = Boolean(token) && preview === null && !loadFailed;

  useEffect(() => {
    if (!token || preview !== null || loadFailed) return;
    let cancelled = false;
    previewInvitation(token)
      .then((res) => {
        if (!cancelled) {
          setPreview(res);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, preview, loadFailed]);

  function errorTextOf(err: unknown): string {
    const code = serverCodeOf(err);
    if (code) return t(`auth:invite.error.${code}`);
    return t('auth:invite.error.generic');
  }

  async function handleSignOutInPlace() {
    setBusy(true);
    setActionError(null);
    try {
      await authClient.post(`${apiBase}/auth/logout`).catch(() => {});
      useAuthStore.getState().reset();
      try { sessionStorage.removeItem(MUTE_KEY); } catch { /* sessionStorage unavailable */ }
      clearCachedElevationReason();
      forgetSignedInTabStorage();
      qc.clear();
      tellOtherTabs({ type: 'signed-out' });
      setSignInPassword('');
    } finally {
      setBusy(false);
    }
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!preview || preview.status !== 'valid') return;
    setBusy(true);
    setActionError(null);
    try {
      await useAuthStore.getState().login({
        emailOrUserName: preview.email,
        password: signInPassword,
      });
      setSignInPassword('');
    } catch (err) {
      const status = httpStatusOf(err);
      if (status === 401) setActionError(t('auth:login.errorInvalid'));
      else if (status === undefined || status >= 500) setActionError(t('auth:login.errorUnreachable'));
      else setActionError(t('auth:login.errorGeneric'));
    } finally {
      setBusy(false);
    }
  }

  async function handleAcceptExisting() {
    if (!preview || preview.status !== 'valid') return;
    setBusy(true);
    setActionError(null);
    try {
      const accepted = await acceptInvitation(token);
      // tokenVersion was incremented on accept: refresh first so the new org
      // permissions are present before opening the organization.
      setExplicitOrgId(accepted.organizationId);
      try {
        await refreshAccessToken();
      } catch {
        // The person has joined already: a second try would only say that the
        // invitation is used. Loading the app again renews the session.
        loadPage('/home');
        return;
      }
      await qc.invalidateQueries({ queryKey: ['organizations'] });
      pushAlert({
        variant: 'success',
        title: t('auth:invite.success', { organization: preview.organizationName }),
      });
      setToken('');
      navigate('/home', { replace: true });
    } catch (err) {
      setActionError(errorTextOf(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleAcceptNew(e: React.FormEvent) {
    e.preventDefault();
    if (!preview || preview.status !== 'valid') return;
    setActionError(null);
    if (!name.trim()) {
      setActionError(t('auth:login.errorRequired'));
      return;
    }
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setActionError(t('auth:resetPassword.errorTooShort'));
      return;
    }
    if (pwTooWeak) {
      setActionError(t('auth:resetPassword.errorTooWeak'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setActionError(t('auth:resetPassword.errorMismatch'));
      return;
    }

    setBusy(true);
    try {
      const res = await acceptNewInvitation({
        token,
        name: name.trim(),
        password: newPassword,
      });
      const signIn = signInOf(decodeAccessToken(res.accessToken));
      rememberSignIn(signIn);
      tellOtherTabs({ type: 'signed-in', ...signIn });
      applySession(res.accessToken, res.user);
      setExplicitOrgId(res.organizationId);
      await qc.invalidateQueries({ queryKey: ['organizations'] });
      pushAlert({
        variant: 'success',
        title: t('auth:invite.success', { organization: preview.organizationName }),
      });
      setToken('');
      navigate('/home', { replace: true });
    } catch (err) {
      setActionError(errorTextOf(err));
    } finally {
      setBusy(false);
    }
  }

  const signedInMatches =
    isAuthenticated &&
    user !== null &&
    preview?.status === 'valid' &&
    user.emailOrUserName.toLowerCase() === preview.email.toLowerCase();

  const signedInMismatch =
    isAuthenticated &&
    user !== null &&
    preview?.status === 'valid' &&
    user.emailOrUserName.toLowerCase() !== preview.email.toLowerCase();

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted px-4 py-8">
      <div className="w-full max-w-md rounded-lg border border-border bg-bg p-6 shadow-sm">
        <div className="mb-2 flex items-center justify-center gap-1.5">
          <img src="/logo.svg" alt={t('auth:login.logoAlt')} className="h-7 w-7" />
          <span className="font-bold text-primary">{t('common:app.brand')}</span>
        </div>
        <h1 className="mb-4 text-center text-lg font-semibold text-fg">
          {t('auth:invite.title')}
        </h1>

        {loading && <LoadingState label={t('auth:invite.loading')} />}

        {!loading && !token && !preview && (
          <Banner intent="warning" role="alert">
            {t('auth:invite.missing')}
          </Banner>
        )}

        {!loading && loadFailed && (
          <div className="space-y-3">
            <Banner intent="danger" role="alert">
              {t('auth:invite.loadError')}
            </Banner>
            <SecondaryButton type="button" className="w-full" onClick={() => setLoadFailed(false)}>
              {t('common:actions.retry')}
            </SecondaryButton>
          </div>
        )}

        {!loading && preview && preview.status !== 'valid' && (
          <Banner intent="warning" role="alert">
            {t(`auth:invite.${preview.status}`)}
          </Banner>
        )}

        {!loading && preview?.status === 'valid' && (
          <div className="space-y-4">
            <p className="text-center text-sm text-fg">
              {t('auth:invite.summary', { organization: preview.organizationName })}
            </p>

            <dl className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-muted-fg">{t('auth:invite.emailLabel')}</dt>
                <dd className="font-medium text-fg break-all">{preview.email}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-muted-fg">{t('auth:invite.roleLabel')}</dt>
                <dd className="font-medium text-fg">{t(`admin:orgRole.${preview.roleENUM}`)}</dd>
              </div>
              <p className="text-xs text-muted-fg">
                {t(`admin:orgRoleDescription.${preview.roleENUM}`)}
              </p>
              <div className="flex flex-wrap justify-between gap-2 pt-1">
                <dt className="text-muted-fg">{t('auth:invite.expiresLabel')}</dt>
                <dd className="text-fg">{formatDateOnly(preview.expiresAt)}</dd>
              </div>
            </dl>

            {actionError && (
              <Banner intent="danger" role="alert">
                {actionError}
              </Banner>
            )}

            {signedInMismatch && user && (
              <div className="space-y-3">
                <Banner intent="warning" role="alert">
                  {t('auth:invite.wrongAccount', {
                    currentEmail: user.emailOrUserName,
                    invitedEmail: preview.email,
                  })}
                </Banner>
                <SecondaryButton
                  type="button"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void handleSignOutInPlace()}
                >
                  {t('auth:invite.signOutAction')}
                </SecondaryButton>
              </div>
            )}

            {signedInMatches && (
              <PrimaryButton
                type="button"
                className="w-full"
                disabled={busy}
                onClick={() => void handleAcceptExisting()}
              >
                {busy ? t('auth:invite.accepting') : t('auth:invite.acceptSubmit')}
              </PrimaryButton>
            )}

            {!isAuthenticated && preview.hasAccount && (
              <form onSubmit={(e) => void handleSignIn(e)} className="space-y-3" noValidate>
                <p className="text-sm text-muted-fg">
                  {t('auth:invite.signInPrompt', { email: preview.email })}
                </p>
                <Field>
                  <Label htmlFor="invite-signin-password">{t('auth:login.passwordLabel')}</Label>
                  <Input
                    id="invite-signin-password"
                    type="password"
                    autoComplete="current-password"
                    value={signInPassword}
                    onChange={(e) => setSignInPassword(e.target.value)}
                    required
                  />
                </Field>
                <PrimaryButton type="submit" className="w-full" disabled={busy || !signInPassword}>
                  {t('auth:invite.signInSubmit')}
                </PrimaryButton>
              </form>
            )}

            {!isAuthenticated && !preview.hasAccount && (
              <form onSubmit={(e) => void handleAcceptNew(e)} className="space-y-3" noValidate>
                <p className="text-sm text-muted-fg">
                  {t('auth:invite.createPrompt', { organization: preview.organizationName })}
                </p>
                <Field>
                  <Label htmlFor="invite-name">{t('auth:invite.nameLabel')}</Label>
                  <Input
                    id="invite-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                    required
                  />
                </Field>
                <Field>
                  <Label htmlFor="invite-new-password">
                    {t('auth:resetPassword.newPasswordLabel')}
                  </Label>
                  <PasswordStrengthField
                    inputId="invite-new-password"
                    ariaLabel={t('auth:resetPassword.newPasswordLabel')}
                    userInputs={[preview.email, name]}
                    value={newPassword}
                    onChange={(value, validity) => {
                      setNewPassword(value);
                      setPwTooWeak(value.length >= PASSWORD_MIN_LENGTH && validity.score < PASSWORD_MIN_SCORE);
                    }}
                  />
                </Field>
                <Field>
                  <Label htmlFor="invite-confirm-password">
                    {t('auth:resetPassword.confirmPasswordLabel')}
                  </Label>
                  <Input
                    id="invite-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </Field>
                <PrimaryButton type="submit" className="w-full" disabled={busy}>
                  {busy ? t('auth:invite.creating') : t('auth:invite.createAndAccept')}
                </PrimaryButton>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
