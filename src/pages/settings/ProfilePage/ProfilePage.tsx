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

  const onSaveProfile = profileForm.handleSubmit(async (values) => {
    await updateProfile.mutateAsync(values);
    // Keep the local store in sync after a successful save
    setPref(values.preferredTheme as ThemePref);
    pushAlert({ variant: 'success', title: t('profile.toast.updated') });
  });

  const onChangePassword = passwordForm.handleSubmit(async (values) => {
    setPwError(null);
    if (values.newPassword !== values.confirmPassword) {
      setPwError("Passwords don't match");
      return;
    }
    if (values.newPassword.length < 8) {
      setPwError('Password must be at least 8 characters');
      return;
    }
    try {
      await changePassword.mutateAsync({ oldPassword: values.oldPassword, newPassword: values.newPassword });
      passwordForm.reset();
      pushAlert({ variant: 'success', title: 'Password changed' });
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 400) setPwError('Current password is incorrect');
      else setPwError('Could not change password');
    }
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Profile</h1>
        <p className="mt-1 text-sm text-muted-fg">Manage your account.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>Display name, language, and theme.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" value={profile?.user.emailOrUserName ?? ''} disabled readOnly />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="name">Name</Label>
              <Input id="name" {...profileForm.register('name', { required: 'Required' })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="lang">Preferred language</Label>
                <LanguageSwitcher />
              </div>
              <div className="space-y-1.5">
                <Label>Preferred theme</Label>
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
              {updateProfile.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
          <CardDescription>Change the password for this account.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onChangePassword} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="oldPassword">Current password</Label>
              <Input
                id="oldPassword"
                type="password"
                autoComplete="current-password"
                {...passwordForm.register('oldPassword', { required: 'Required' })}
              />
            </div>
            <Separator />
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">New password</Label>
              <Input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                {...passwordForm.register('newPassword', { required: 'Required' })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">Confirm new password</Label>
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
              {changePassword.isPending ? 'Changing…' : 'Change password'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
