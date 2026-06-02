import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  FormDialog,
  CancelButton,
  SaveButton,
  Input,
  Field,
  Label,
  ErrorMessage,
  Banner,
} from '@/components/ui';
import { useAddUser } from '@/api/admin-users/useAddUser';
import { useAlertStore } from '@/stores/alertStore';

interface AddUserForm {
  emailOrUserName: string;
  name: string;
  temporaryPassword: string;
}

const formSchema = z.object({
  emailOrUserName: z
    .string()
    .min(1, 'Required')
    .refine((s) => s.includes('@') || s.length >= 3, {
      message: 'Enter an email or username (≥3 chars)',
    }),
  name: z.string().min(1, 'Required'),
  temporaryPassword: z.string().min(8, 'Must be at least 8 characters'),
});

export interface AddUserModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddUserModal(props: AddUserModalProps) {
  // Re-mount the inner component each time it opens so the form starts
  // with pristine state (no stale values, no stale server error).
  if (!props.open) return null;
  return <AddUserModalInner key="open" {...props} />;
}

function AddUserModalInner({ open, onOpenChange }: AddUserModalProps) {
  const { t } = useTranslation('admin');
  const addUser = useAddUser();
  const pushAlert = useAlertStore((s) => s.push);
  const [serverError, setServerError] = useState<string | null>(null);

  const { register, handleSubmit, formState } = useForm<AddUserForm>({
    defaultValues: { emailOrUserName: '', name: '', temporaryPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const parsed = formSchema.safeParse(values);
    if (!parsed.success) {
      setServerError(parsed.error.issues[0]?.message ?? t('users.addUser.invalidForm'));
      return;
    }
    try {
      await addUser.mutateAsync(parsed.data);
      pushAlert({ variant: 'success', title: t('users.addUser.created') });
      onOpenChange(false);
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number; data?: { message?: string } } })?.response;
      if (status?.status === 409) setServerError(status.data?.message ?? t('users.addUser.emailAlreadyInUse'));
      else setServerError(status?.data?.message ?? t('users.addUser.couldNotCreate'));
    }
  });

  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('users.addUser.title')}
      description={t('users.addUser.description')}
      size="lg"
      footer={
        <>
          <CancelButton
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={addUser.isPending}
          >
            {t('common:actions.cancel')}
          </CancelButton>
          <SaveButton form="add-user-form" disabled={addUser.isPending}>
            {addUser.isPending ? t('users.addUser.creating') : t('users.addUser.createButton')}
          </SaveButton>
        </>
      }
    >
      <form id="add-user-form" onSubmit={onSubmit} className="space-y-4">
        <Field>
          <Label htmlFor="emailOrUserName">{t('users.addUser.emailOrUsernameLabel')}</Label>
          <Input
            id="emailOrUserName"
            autoComplete="off"
            invalid={!!formState.errors.emailOrUserName}
            {...register('emailOrUserName', { required: t('common:form.requiredField') })}
          />
          {formState.errors.emailOrUserName && (
            <ErrorMessage>{formState.errors.emailOrUserName.message}</ErrorMessage>
          )}
        </Field>
        <Field>
          <Label htmlFor="add-user-name">{t('users.addUser.nameLabel')}</Label>
          <Input
            id="add-user-name"
            autoComplete="off"
            invalid={!!formState.errors.name}
            {...register('name', { required: t('common:form.requiredField') })}
          />
          {formState.errors.name && (
            <ErrorMessage>{formState.errors.name.message}</ErrorMessage>
          )}
        </Field>
        <Field>
          <Label htmlFor="temporaryPassword">{t('users.addUser.tempPasswordLabel')}</Label>
          <Input
            id="temporaryPassword"
            type="password"
            autoComplete="new-password"
            invalid={!!formState.errors.temporaryPassword}
            {...register('temporaryPassword', { required: t('common:form.requiredField'), minLength: 8 })}
          />
          {formState.errors.temporaryPassword && (
            <ErrorMessage>
              {formState.errors.temporaryPassword.message ?? t('common:form.requiredField')}
            </ErrorMessage>
          )}
        </Field>
        {serverError && (
          <div role="alert">
            <Banner intent="danger">{serverError}</Banner>
          </div>
        )}
      </form>
    </FormDialog>
  );
}
