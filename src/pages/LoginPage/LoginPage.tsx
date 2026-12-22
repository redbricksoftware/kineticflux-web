import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/auth/authStore';
import { isSafePathRedirect } from '@/lib/isSafeSignedUrl';
import { httpStatusOf } from '@/lib/httpError';
import {
  TextField,
  SaveButton,
  AppLink,
  Banner,
  Field,
  Label,
  ErrorMessage,
  Input,
} from '@/components/ui';

interface FormValues {
  emailOrUserName: string;
  password: string;
}

export function LoginPage() {
  const { t } = useTranslation(['auth', 'common']);
  const login = useAuthStore((s) => s.login);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    control,
    register,
    handleSubmit,
    formState: { isSubmitting, errors },
  } = useForm<FormValues>({ defaultValues: { emailOrUserName: '', password: '' } });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const raw = params.get('redirect') ?? '/';
      // WEB-SEC-006: isSafePathRedirect also rejects a backslash-smuggled
      // target (e.g. "/\evil.com"), which the browser's URL parser would
      // otherwise normalize to a cross-origin "//evil.com" navigation.
      const redirect = isSafePathRedirect(raw) ? raw : '/';
      await login(values, redirect);
      navigate(redirect, { replace: true });
    } catch (e: unknown) {
      // RW-POLISH-web-4: classify with the same outage-vs-invalid split used
      // elsewhere (httpStatusOf/messageFor pattern, src/lib/httpError.ts) —
      // 401 is a real wrong-credentials denial; an undefined status (network
      // error) or 5xx means svc itself is unreachable, which previously
      // showed the SAME generic "sign-in failed" copy as a typo'd password.
      const status = httpStatusOf(e);
      if (status === 401) setServerError(t('auth:login.errorInvalid'));
      else if (status === undefined || status >= 500) setServerError(t('auth:login.errorUnreachable'));
      else setServerError(t('auth:login.errorGeneric'));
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
        <div className="mb-5 text-center text-sm text-muted-fg">
          {t('auth:login.subtitle')}
        </div>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <TextField
            control={control}
            name="emailOrUserName"
            label={t('auth:login.emailOrUsernameLabel')}
            type="text"
            autoComplete="username"
            rules={{ required: t('auth:login.errorRequired') }}
          />
          <Field>
            <Label>{t('auth:login.passwordLabel')}</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                {...register('password', { required: t('auth:login.errorRequired') })}
              />
              {/* eslint-disable-next-line no-restricted-syntax -- inline password-reveal toggle overlaid inside the input; an intent button forces `relative` + button padding, breaking the absolute text overlay */}
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-fg hover:text-fg"
                onClick={() => setShowPassword((p) => !p)}
              >
                {showPassword ? t('auth:login.passwordHide') : t('auth:login.passwordShow')}
              </button>
            </div>
            {errors.password ? (
              <ErrorMessage>{errors.password.message}</ErrorMessage>
            ) : null}
            <div className="text-right">
              <AppLink href="/auth/forgot-password" className="text-xs text-muted-fg hover:text-fg">
                {t('auth:login.forgotPasswordLink')}
              </AppLink>
            </div>
          </Field>
          {serverError && (
            <Banner intent="danger">
              {serverError}
            </Banner>
          )}
          <SaveButton className="w-full" disabled={isSubmitting}>
            {isSubmitting ? t('auth:login.submitting') : t('auth:login.submit')}
          </SaveButton>
        </form>
      </div>
    </div>
  );
}
