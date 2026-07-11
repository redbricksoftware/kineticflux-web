import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useForm, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/auth/authStore';
import { useChangePassword } from '@/api/auth/useChangePassword';
import { httpStatusOf, messageFor } from '@/lib/httpError';
import {
  TextField,
  SaveButton,
  Banner,
} from '@/components/ui';
import { PasswordStrengthField } from '@/components/ui/PasswordStrengthField';

interface FormValues {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

/**
 * PL-1: chrome-less forced change-password page. A user still flagged
 * `mustChangePassword` lands here via `RequirePasswordChanged` from every
 * other authenticated route; this page is also directly reachable (it sits
 * outside the AppShell branch, wrapped in its own RequireAuth), so it
 * self-redirects once the flag is already clear rather than relying solely
 * on the gate that gets a user here in the first place.
 */
export function ChangePasswordPage() {
  const { t } = useTranslation(['auth', 'common']);
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const applySession = useAuthStore((s) => s.applySession);
  const changePassword = useChangePassword();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    getValues,
    formState: { isSubmitting, errors },
  } = useForm<FormValues>({
    defaultValues: { oldPassword: '', newPassword: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    // The confirmPassword field's own `validate` rule (below) is the client
    // mismatch check — react-hook-form blocks submission before this callback
    // runs when it fails, so there is no separate check to duplicate here.
    setServerError(null);
    try {
      const result = await changePassword.mutateAsync({
        oldPassword: values.oldPassword,
        newPassword: values.newPassword,
      });
      applySession(result.accessToken, result.user);
      navigate('/home', { replace: true });
    } catch (e: unknown) {
      if (httpStatusOf(e) === 401) {
        setServerError(t('auth:changePassword.error.wrongCurrent'));
      } else {
        setServerError(messageFor(e, t));
      }
    }
  });

  // Reached directly (not just via the gate that landed a flagged user here):
  // once the flag is already clear there is nothing to do on this page.
  if (!user?.mustChangePassword) {
    return <Navigate to="/home" replace />;
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted">
      <div className="w-full max-w-sm rounded-lg border border-border bg-bg p-6 shadow-sm">
        <div className="mb-1 flex items-center justify-center gap-1.5">
          <img src="/logo.svg" alt={t('auth:login.logoAlt')} className="h-7 w-7" />
          <span className="font-bold text-primary">{t('common:app.brand')}</span>
        </div>
        <h1 className="mb-1 text-center text-base font-semibold">{t('auth:changePassword.title')}</h1>
        <div className="mb-5 text-center text-sm text-muted-fg">
          {t('auth:changePassword.subtitle')}
        </div>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <TextField
            control={control}
            name="oldPassword"
            label={t('auth:changePassword.field.current')}
            type="password"
            autoComplete="current-password"
            rules={{ required: t('auth:login.errorRequired') }}
          />
          <div className="space-y-1.5">
            <Controller
              control={control}
              name="newPassword"
              rules={{ required: t('auth:login.errorRequired') }}
              render={({ field }) => (
                <PasswordStrengthField
                  inputId="newPassword"
                  ariaLabel={t('auth:changePassword.field.new')}
                  value={field.value}
                  userInputs={[user?.emailOrUserName ?? '', user?.name ?? '']}
                  onChange={(value) => field.onChange(value)}
                />
              )}
            />
            {errors.newPassword && (
              <div className="text-xs text-destructive">{errors.newPassword.message}</div>
            )}
          </div>
          <TextField
            control={control}
            name="confirmPassword"
            label={t('auth:changePassword.field.confirm')}
            type="password"
            autoComplete="new-password"
            rules={{
              required: t('auth:login.errorRequired'),
              validate: (v) => v === getValues('newPassword') || t('auth:changePassword.error.mismatch'),
            }}
          />
          {serverError && (
            <div role="alert">
              <Banner intent="danger">{serverError}</Banner>
            </div>
          )}
          <SaveButton className="w-full" disabled={isSubmitting || changePassword.isPending}>
            {t('auth:changePassword.submit')}
          </SaveButton>
        </form>
      </div>
    </div>
  );
}
