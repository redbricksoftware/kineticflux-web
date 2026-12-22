import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useForm, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import { useAlertStore } from '@/stores/alertStore';
import {
  TextField,
  SaveButton,
  AppLink,
  Banner,
} from '@/components/ui';
import {
  PasswordStrengthField,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MIN_SCORE,
} from '@/components/ui/PasswordStrengthField';

interface FormValues {
  newPassword: string;
  confirmPassword: string;
}

export function ResetPasswordPage() {
  const { t } = useTranslation(['auth', 'common']);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Kept here only: in the address it would stay in the history and on the screen
  // for as long as it is valid, which a refused attempt does not end.
  const [token, setToken] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);
  // The link has the code in the fragment, which goes to no server. Older links have it in the query.
  const { hash } = useLocation();
  const inAddress = new URLSearchParams(hash.slice(1)).get('token') ?? params.get('token');
  if (inAddress && inAddress !== token) {
    setToken(inAddress);
    setServerError(null); // it was about the link before
  }
  useEffect(() => {
    if (inAddress === null) return;
    const rest = new URLSearchParams(params);
    rest.delete('token');
    setParams(rest, { replace: true }); // without the fragment
  }, [inAddress, params, setParams]);
  const [pwTooWeak, setPwTooWeak] = useState(false);
  const push = useAlertStore((s) => s.push);

  const {
    control,
    handleSubmit,
    getValues,
    trigger,
    formState: { isSubmitting, errors },
  } = useForm<FormValues>({ defaultValues: { newPassword: '', confirmPassword: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    if (pwTooWeak) {
      setServerError(t('auth:resetPassword.errorTooWeak'));
      return;
    }
    try {
      await client.post('/auth/password-reset/confirm', { token, newPassword: values.newPassword });
      push({ variant: 'success', title: t('auth:resetPassword.success') });
      navigate('/login', { replace: true });
    } catch (e: unknown) {
      const { status, data } = (e as { response?: { status?: number; data?: { code?: unknown } } })?.response ?? {};
      // svc also checks the password against the person's name and email, which
      // this page does not know. A link it does not accept gets a bare 400.
      if (status === 400 && data?.code === 'PASSWORD_TOO_WEAK') {
        setServerError(t('auth:resetPassword.errorWeakForAccount'));
      } else if (status === 400) {
        setServerError(t('auth:resetPassword.errorTokenInvalid'));
      } else {
        setServerError(t('auth:resetPassword.errorGeneric'));
      }
    }
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted">
      <div className="w-full max-w-sm rounded-lg border border-border bg-bg p-6 shadow-sm">
        <div className="mb-1 flex items-center justify-center gap-1.5">
          <img src="/logo.svg" alt={t('auth:login.logoAlt')} className="h-7 w-7" />
          <span className="font-bold text-primary">
            {t('common:app.brand')}
          </span>
        </div>
        <h1 className="mb-1 text-center text-base font-semibold">{t('auth:resetPassword.title')}</h1>
        <div className="mb-5 text-center text-sm text-muted-fg">
          {t('auth:resetPassword.subtitle')}
        </div>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Controller
              control={control}
              name="newPassword"
              rules={{
                required: t('auth:login.errorRequired'),
                validate: (v) => {
                  if (v.length < PASSWORD_MIN_LENGTH) return t('auth:resetPassword.errorTooShort');
                  return true;
                },
              }}
              render={({ field }) => (
                <PasswordStrengthField
                  inputId="newPassword"
                  ariaLabel={t('auth:resetPassword.newPasswordLabel')}
                  value={field.value}
                  onChange={(value, validity) => {
                    field.onChange(value);
                    setPwTooWeak(value.length >= PASSWORD_MIN_LENGTH && validity.score < PASSWORD_MIN_SCORE);
                    // Re-run the confirm field's cross-field match check so the
                    // mismatch error is reactive to edits of the new password.
                    if (getValues('confirmPassword')) void trigger('confirmPassword');
                  }}
                />
              )}
            />
            {errors.newPassword && (
              <div className="text-xs text-destructive">{errors.newPassword.message}</div>
            )}
            {!errors.newPassword && pwTooWeak && (
              <div className="text-xs text-destructive">{t('auth:resetPassword.errorTooWeak')}</div>
            )}
          </div>
          <TextField
            control={control}
            name="confirmPassword"
            label={t('auth:resetPassword.confirmPasswordLabel')}
            type="password"
            autoComplete="new-password"
            rules={{
              required: t('auth:login.errorRequired'),
              validate: (v) =>
                v === getValues('newPassword') || t('auth:resetPassword.errorMismatch'),
            }}
          />
          {(serverError || !token) && (
            <div role="alert">
              <Banner intent="danger">
                {serverError ?? t('auth:resetPassword.noCode')}
              </Banner>
            </div>
          )}
          <SaveButton className="w-full" disabled={isSubmitting || !token}>
            {isSubmitting ? t('auth:resetPassword.submitting') : t('auth:resetPassword.submit')}
          </SaveButton>
          <div className="text-center">
            <AppLink href="/login" className="text-xs text-muted-fg hover:text-fg">
              {t('auth:resetPassword.backToLogin')}
            </AppLink>
          </div>
        </form>
      </div>
    </div>
  );
}
