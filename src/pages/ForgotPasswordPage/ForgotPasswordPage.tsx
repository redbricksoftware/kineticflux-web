import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import {
  TextField,
  SaveButton,
  AppLink,
  Banner,
} from '@/components/ui';

interface FormValues {
  emailOrUserName: string;
}

export function ForgotPasswordPage() {
  const { t } = useTranslation(['auth', 'common']);
  const [succeeded, setSucceeded] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<FormValues>({ defaultValues: { emailOrUserName: '' } });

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
          <span className="font-bold text-primary">
            {t('common:app.brand')}
          </span>
        </div>
        <h1 className="mb-1 text-center text-base font-semibold">{t('auth:forgotPassword.title')}</h1>
        {succeeded ? (
          <div className="space-y-4">
            <p className="text-center text-sm text-muted-fg">{t('auth:forgotPassword.success')}</p>
            <div className="text-center">
              <AppLink href="/login">
                {t('auth:forgotPassword.backToLogin')}
              </AppLink>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-5 text-center text-sm text-muted-fg">
              {t('auth:forgotPassword.subtitle')}
            </div>
            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <TextField
                control={control}
                name="emailOrUserName"
                label={t('auth:forgotPassword.emailLabel')}
                type="email"
                autoComplete="email"
                rules={{ required: t('auth:login.errorRequired') }}
              />
              {serverError && (
                <div role="alert">
                  <Banner intent="danger">
                    {serverError}
                  </Banner>
                </div>
              )}
              <SaveButton className="w-full" disabled={isSubmitting}>
                {isSubmitting ? t('auth:forgotPassword.submitting') : t('auth:forgotPassword.submit')}
              </SaveButton>
              <div className="text-center">
                <AppLink href="/login" className="text-xs text-muted-fg hover:text-fg">
                  {t('auth:forgotPassword.backToLogin')}
                </AppLink>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
