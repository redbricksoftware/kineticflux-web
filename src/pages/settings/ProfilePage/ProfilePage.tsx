import { useEffect, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useProfile } from '@/api/auth/useProfile';
import { useUpdateProfile } from '@/api/auth/useUpdateProfile';
import { useChangePassword } from '@/api/auth/useChangePassword';
import { useAlertStore } from '@/stores/alertStore';
import { useThemeStore, type ThemePref } from '@/stores/themeStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  PasswordStrengthField,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MIN_SCORE,
} from '@/components/ui/PasswordStrengthField';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';

interface ProfileForm {
  name: string;
  preferredTheme: string;
}

interface PasswordForm {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function ProfilePage() {
  const { t } = useTranslation('settings');
  const { data: profile } = useProfile();
  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();
  const pushAlert = useAlertStore((s) => s.push);
  const setPref = useThemeStore((s) => s.setPref);

  const profileForm = useForm<ProfileForm>({
    defaultValues: { name: '', preferredTheme: 'light' },
  });
  const passwordForm = useForm<PasswordForm>();

  useEffect(() => {
    if (profile) {
      profileForm.reset({
        name: profile.user.name,
        preferredTheme: profile.user.preferredTheme ?? 'light',
      });
    }
  }, [profile, profileForm]);

  const [pwError, setPwError] = useState<string | null>(null);
  const [pwScore, setPwScore] = useState(0);

  const onSaveProfile = profileForm.handleSubmit(async (values) => {
    await updateProfile.mutateAsync(values);
    // Keep the local store in sync after a successful save
    setPref(values.preferredTheme as ThemePref);
    pushAlert({ variant: 'success', title: t('profile.toast.updated') });
  });

  const onChangePassword = passwordForm.handleSubmit(async (values) => {
    setPwError(null);
    if (values.newPassword !== values.confirmPassword) {
      setPwError(t('password.error.mismatch'));
      return;
    }
    if (values.newPassword.length < PASSWORD_MIN_LENGTH) {
      setPwError(t('password.error.tooShort'));
      return;
    }
    if (pwScore < PASSWORD_MIN_SCORE) {
      setPwError(t('password.error.tooWeak'));
      return;
    }
    try {
      await changePassword.mutateAsync({ oldPassword: values.oldPassword, newPassword: values.newPassword });
      passwordForm.reset();
      pushAlert({ variant: 'success', title: t('password.toast.changed') });
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 400) setPwError(t('password.error.currentIncorrect'));
      else setPwError(t('password.error.generic'));
    }
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">{t('profile.page.title')}</h1>
        <p className="mt-1 text-sm text-muted-fg">{t('profile.page.description')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('profile.card.title')}</CardTitle>
          <CardDescription>{t('profile.card.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">{t('profile.field.email')}</Label>
              <Input id="email" value={profile?.user.emailOrUserName ?? ''} disabled readOnly />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name">{t('profile.field.name')}</Label>
              <Input id="name" {...profileForm.register('name', { required: 'Required' })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="lang">{t('profile.field.preferredLanguage')}</Label>
                <LanguageSwitcher />
              </div>
              <div className="space-y-1.5">
                <Label>{t('profile.field.theme')}</Label>
                <div className="pt-1">
                  <Controller
                    control={profileForm.control}
                    name="preferredTheme"
                    render={({ field }) => (
                      <ThemeToggle
                        value={field.value as ThemePref}
                        onChange={(pref) => {
                          field.onChange(pref);
                          setPref(pref);
                        }}
                      />
                    )}
                  />
                </div>
              </div>
            </div>
            <Button type="submit" disabled={updateProfile.isPending || !profileForm.formState.isDirty}>
              {updateProfile.isPending ? t('profile.actions.saving') : t('profile.actions.save')}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('password.card.title')}</CardTitle>
          <CardDescription>{t('password.card.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onChangePassword} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="oldPassword">{t('password.field.current')}</Label>
              <Input
                id="oldPassword"
                type="password"
                autoComplete="current-password"
                {...passwordForm.register('oldPassword', { required: 'Required' })}
              />
            </div>
            <Separator />
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">{t('password.field.new')}</Label>
              <Controller
                control={passwordForm.control}
                name="newPassword"
                rules={{ required: 'Required' }}
                render={({ field }) => (
                  <PasswordStrengthField
                    inputId="newPassword"
                    ariaLabel={t('password.field.new')}
                    value={field.value ?? ''}
                    userInputs={[
                      profile?.user.emailOrUserName ?? '',
                      profile?.user.name ?? '',
                    ]}
                    onChange={(value, validity) => {
                      field.onChange(value);
                      setPwScore(validity.score);
                    }}
                  />
                )}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">{t('password.field.confirm')}</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                {...passwordForm.register('confirmPassword', { required: 'Required' })}
              />
            </div>
            {pwError && (
              <div role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-900">
                {pwError}
              </div>
            )}
            <Button type="submit" disabled={changePassword.isPending}>
              {changePassword.isPending ? t('password.actions.changing') : t('password.actions.change')}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
