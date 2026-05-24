import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import { useAlertStore } from '@/stores/alertStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface FormValues {
  newPassword: string;
  confirmPassword: string;
}

export function ResetPasswordPage() {
  const { t } = useTranslation(['auth', 'common']);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [serverError, setServerError] = useState<string | null>(null);
  const push = useAlertStore((s) => s.push);

  const {
    register,
    handleSubmit,
    watch,
    formState: { isSubmitting, errors },
  } = useForm<FormValues>();

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await client.post('/auth/password-reset/confirm', { token, newPassword: values.newPassword });
      push({ variant: 'success', title: t('auth:resetPassword.success') });
      navigate('/login', { replace: true });
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 400) {
        const data = (e as { response?: { data?: { message?: string } } })?.response?.data;
        const msg = typeof data?.message === 'string' ? data.message : null;
        setServerError(msg ?? t('auth:resetPassword.errorTokenInvalid'));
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
          <span className="font-bold" style={{ color: '#0B4B2A' }}>
            {t('common:app.brand')}
          </span>
        </div>
        <h1 className="mb-1 text-center text-base font-semibold">{t('auth:resetPassword.title')}</h1>
        <div className="mb-5 text-center text-sm text-muted-fg">
          {t('auth:resetPassword.subtitle')}
        </div>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="newPassword">{t('auth:resetPassword.newPasswordLabel')}</Label>
            <Input
              id="newPassword"
              type="password"
              autoComplete="new-password"
              {...register('newPassword', {
                required: t('auth:login.errorRequired'),
                minLength: {
                  value: 8,
                  message: t('auth:resetPassword.errorTooShort'),
                },
              })}
            />
            {errors.newPassword && (
              <div className="text-xs text-destructive">{errors.newPassword.message}</div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirmPassword">{t('auth:resetPassword.confirmPasswordLabel')}</Label>
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              {...register('confirmPassword', {
                required: t('auth:login.errorRequired'),
                validate: (v) =>
                  v === watch('newPassword') || t('auth:resetPassword.errorMismatch'),
              })}
            />
            {errors.confirmPassword && (
              <div className="text-xs text-destructive">{errors.confirmPassword.message}</div>
            )}
          </div>
          {serverError && (
            <div role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-900">
              {serverError}
            </div>
          )}
          <Button type="submit" className="w-full" disabled={isSubmitting || !token}>
            {isSubmitting ? t('auth:resetPassword.submitting') : t('auth:resetPassword.submit')}
          </Button>
          <div className="text-center">
            <Link to="/login" className="text-xs text-muted-fg hover:text-fg hover:underline">
              {t('auth:resetPassword.backToLogin')}
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
