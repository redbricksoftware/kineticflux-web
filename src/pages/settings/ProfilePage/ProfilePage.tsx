import { useState } from 'react';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useProfile } from '@/api/auth/useProfile';
import { useUpdateProfile } from '@/api/auth/useUpdateProfile';
import { useChangePassword } from '@/api/auth/useChangePassword';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
import { httpStatusOf, messageFor } from '@/lib/httpError';
import { useThemeStore } from '@/stores/themeStore';
import {
  SaveButton,
  Input,
  Field,
  Label,
  Divider,
  RefreshFailed,
  EditsOf,
  UnsavedForm,
} from '@/components/ui';
import {
  PasswordStrengthField,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MIN_SCORE,
} from '@/components/ui/PasswordStrengthField';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { PageHeader, Section } from '@/components/ui';
import { Text } from '@/components/ui';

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
  const profileQuery = useProfile();
  const { data: profile } = profileQuery;
  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();
  const applySession = useAuthStore((s) => s.applySession);
  const updateUser = useAuthStore((s) => s.updateUser);
  const pushAlert = useAlertStore((s) => s.push);
  const themePref = useThemeStore((s) => s.pref);
  const setPref = useThemeStore((s) => s.setPref);

  const profileForm = useForm<ProfileForm>({
    defaultValues: { name: '', preferredTheme: 'light' },
  });
  const passwordForm = useForm<PasswordForm>({
    defaultValues: { oldPassword: '', newPassword: '', confirmPassword: '' },
  });

  // PATTERN-RENDERSYNC: sync profile → form at render time with a sentinel
  // starting undefined so cache-hit / mount-with-data doesn't skip the first sync.
  const [syncedProfile, setSyncedProfile] = useState<typeof profile>(undefined);
  if (profile !== syncedProfile) {
    setSyncedProfile(profile);
    if (profile) {
      profileForm.reset({
        name: profile.user.name,
        preferredTheme: profile.user.preferredTheme ?? 'light',
      });
    }
  }

  const [pwError, setPwError] = useState<string | null>(null);
  const [pwScore, setPwScore] = useState(0);
  const [oldPw, newPw, confirmPw] = useWatch({
    control: passwordForm.control,
    name: ['oldPassword', 'newPassword', 'confirmPassword'],
  });
  const canSubmitPassword = Boolean(oldPw && newPw && confirmPw) && !changePassword.isPending;

  const onSaveProfile = profileForm.handleSubmit(async (values) => {
    const nextTheme = themePref;
    await updateProfile.mutateAsync({ ...values, preferredTheme: nextTheme });
    // Keep the local theme and cached header user name in sync after save
    setPref(nextTheme);
    updateUser({ name: values.name, preferredTheme: nextTheme });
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
      const result = await changePassword.mutateAsync({
        oldPassword: values.oldPassword,
        newPassword: values.newPassword,
      });
      // PL-1 (Task 9): the endpoint now rotates the access token + refresh
      // cookie on every successful change (not just the forced first-change
      // flow), so the in-memory session must adopt the new token here too —
      // otherwise the NEXT authenticated request 401s against the
      // now-invalidated old token (self-401-after-change).
      applySession(result.accessToken, result.user);
      passwordForm.reset();
      pushAlert({ variant: 'success', title: t('password.toast.changed') });
    } catch (e: unknown) {
      // web-34-F3: a 400 can mean current password wrong OR new password fails
      // server-side policy (complexity, reuse). Use messageFor() for 4xx so the
      // server-provided message is shown (e.g. "new password too similar to old"),
      // rather than always reporting "current password incorrect" for every 400.
      // The 401 of this route means a wrong current password, not a lack of permission.
      setPwError(httpStatusOf(e) === 401 ? t('password.error.currentIncorrect') : messageFor(e, t));
    }
  });

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6">
      <PageHeader
        title={t('profile.page.title')}
        description={t('profile.page.description')}
      />

      <RefreshFailed query={profileQuery} />
      <Section title={t('profile.card.title')}>
        <Text className="mb-4">{t('profile.card.description')}</Text>
        <form onSubmit={onSaveProfile} className="space-y-4">
          <UnsavedForm active={profileForm.formState.isDirty} />
          <Field>
            <Label htmlFor="email">{t('profile.field.email')}</Label>
            <Input id="email" value={profile?.user.emailOrUserName ?? ''} disabled readOnly />
          </Field>
          <Field>
            <Label htmlFor="name">{t('profile.field.name')}</Label>
            <Input id="name" {...profileForm.register('name', { required: 'Required' })} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field>
              <Label htmlFor="lang">{t('profile.field.preferredLanguage')}</Label>
              <LanguageSwitcher />
            </Field>
            <Field>
              <Label>{t('profile.field.theme')}</Label>
              <div className="pt-1">
                <Controller
                  control={profileForm.control}
                  name="preferredTheme"
                  render={({ field }) => (
                    <ThemeToggle
                      value={themePref}
                      onChange={(pref) => {
                        field.onChange(pref);
                        setPref(pref);
                      }}
                    />
                  )}
                />
              </div>
            </Field>
          </div>
          <EditsOf query={profileQuery}>
            <SaveButton disabled={updateProfile.isPending || !profileForm.formState.isDirty}>
              {updateProfile.isPending ? t('profile.actions.saving') : t('profile.actions.save')}
            </SaveButton>
          </EditsOf>
        </form>
      </Section>

      <Divider />

      <Section title={t('password.card.title')}>
        <Text className="mb-4">{t('password.card.description')}</Text>
        <form onSubmit={onChangePassword} className="space-y-4">
          <Field>
            <Label htmlFor="oldPassword">{t('password.field.current')}</Label>
            <Input
              id="oldPassword"
              type="password"
              autoComplete="current-password"
              {...passwordForm.register('oldPassword', { required: 'Required' })}
            />
          </Field>
          <Divider />
          <Field>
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
          </Field>
          <Field>
            <Label htmlFor="confirmPassword">{t('password.field.confirm')}</Label>
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              {...passwordForm.register('confirmPassword', { required: 'Required' })}
            />
          </Field>
          {pwError && (
            <div role="alert" className="rounded-md bg-red-50 p-2 text-xs text-red-900">
              {pwError}
            </div>
          )}
          <SaveButton disabled={!canSubmitPassword}>
            {changePassword.isPending ? t('password.actions.changing') : t('password.actions.change')}
          </SaveButton>
        </form>
      </Section>
    </div>
  );
}
