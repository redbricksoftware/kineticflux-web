import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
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
import { EMAIL_PATTERN } from '@/lib/email';
import { httpStatusOf, messageFor } from '@/lib/httpError';

interface AddUserForm {
  emailOrUserName: string;
  name: string;
}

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
    defaultValues: { emailOrUserName: '', name: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const email = values.emailOrUserName.trim();
    try {
      const created = await addUser.mutateAsync({ emailOrUserName: email, name: values.name });
      // Without the link nobody can use the account, so a failed email stays on the screen.
      pushAlert(
        created.setPasswordLinkSent
          ? { variant: 'success', title: t('users.addUser.created'), description: t('users.addUser.linkSent', { email }) }
          : { variant: 'warning', title: t('users.addUser.created'), description: t(created.mailSetUp ? 'users.addUser.linkNotSent' : 'users.addUser.mailNotSetUp'), ttl: null },
      );
      onOpenChange(false);
    } catch (e: unknown) {
      setServerError(httpStatusOf(e) === 409 ? t('users.addUser.emailAlreadyInUse') : messageFor(e, t));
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
      <form id="add-user-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field>
          <Label htmlFor="emailOrUserName">{t('users.addUser.emailLabel')}</Label>
          <Input
            id="emailOrUserName"
            type="email"
            autoComplete="off"
            invalid={!!formState.errors.emailOrUserName}
            {...register('emailOrUserName', {
              required: t('common:form.requiredField'),
              pattern: { value: EMAIL_PATTERN, message: t('users.addUser.invalidEmail') },
            })}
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
        {serverError && (
          <div role="alert">
            <Banner intent="danger">{serverError}</Banner>
          </div>
        )}
      </form>
    </FormDialog>
  );
}
