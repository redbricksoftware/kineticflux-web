import { useState } from 'react';
import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface FormValues {
  emailOrUserName: string;
}

export function ForgotPasswordPage() {
  const { t } = useTranslation(['auth', 'common']);
  const [succeeded, setSucceeded] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { isSubmitting, errors },
  } = useForm<FormValues>();

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await client.post('/auth/password-reset/request', { emailOrUserName: values.emailOrUserName });
      setSucceeded(true);
    } catch {
      setServerError(t('auth:forgotPassword.errorGeneric'));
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
        <h1 className="mb-1 text-center text-base font-semibold">{t('auth:forgotPassword.title')}</h1>
        {succeeded ? (
          <div className="space-y-4">
            <p className="text-center text-sm text-muted-fg">{t('auth:forgotPassword.success')}</p>
            <div className="text-center">
              <Link to="/login" className="text-xs text-primary hover:underline">
                {t('auth:forgotPassword.backToLogin')}
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-5 text-center text-sm text-muted-fg">
              {t('auth:forgotPassword.subtitle')}
            </div>
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="emailOrUserName">{t('auth:forgotPassword.emailLabel')}</Label>
                <Input
                  id="emailOrUserName"
                  type="email"
                  autoComplete="email"
                  {...register('emailOrUserName', { required: t('auth:login.errorRequired') })}
                />
                {errors.emailOrUserName && (
                  <div className="text-xs text-destructive">{errors.emailOrUserName.message}</div>
                )}
              </div>
              {serverError && (
                <div role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-900">
                  {serverError}
                </div>
              )}
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting ? t('auth:forgotPassword.submitting') : t('auth:forgotPassword.submit')}
              </Button>
              <div className="text-center">
                <Link to="/login" className="text-xs text-muted-fg hover:text-fg hover:underline">
                  {t('auth:forgotPassword.backToLogin')}
                </Link>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
