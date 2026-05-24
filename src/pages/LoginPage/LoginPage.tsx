import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/auth/authStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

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
    register,
    handleSubmit,
    formState: { isSubmitting, errors },
  } = useForm<FormValues>();

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await login(values);
      const raw = params.get('redirect') ?? '/';
      const redirect = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
      navigate(redirect, { replace: true });
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 401) setServerError(t('auth:login.errorInvalid'));
      else setServerError(t('auth:login.errorGeneric'));
    }
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted">
      <div className="w-full max-w-sm rounded-lg border border-border bg-bg p-6 shadow-sm">
        <div className="mb-1 flex items-center justify-center gap-1.5">
          <img src="/logo.svg" alt={t('auth:login.logoAlt')} className="h-7 w-7" />
          <span className="font-bold" style={{ color: '#0B4B2A' }}>
            {t('common:app.brand')}
          </span>
        </div>
        <div className="mb-5 text-center text-sm text-muted-fg">
          {t('auth:login.subtitle')}
        </div>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="emailOrUserName">{t('auth:login.emailOrUsernameLabel')}</Label>
            <Input
              id="emailOrUserName"
              type="text"
              autoComplete="username"
              {...register('emailOrUserName', { required: t('auth:login.errorRequired') })}
            />
            {errors.emailOrUserName && (
              <div className="text-xs text-destructive">{errors.emailOrUserName.message}</div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">{t('auth:login.passwordLabel')}</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                {...register('password', { required: t('auth:login.errorRequired') })}
              />
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-fg hover:text-fg"
                onClick={() => setShowPassword((p) => !p)}
              >
                {showPassword ? t('auth:login.passwordHide') : t('auth:login.passwordShow')}
              </button>
            </div>
            {errors.password && (
              <div className="text-xs text-destructive">{errors.password.message}</div>
            )}
            <div className="text-right">
              <Link to="/auth/forgot-password" className="text-xs text-muted-fg hover:text-fg hover:underline">
                {t('auth:login.forgotPasswordLink')}
              </Link>
            </div>
          </div>
          {serverError && (
            <div role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-900">
              {serverError}
            </div>
          )}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? t('auth:login.submitting') : t('auth:login.submit')}
          </Button>
        </form>
      </div>
    </div>
  );
}
