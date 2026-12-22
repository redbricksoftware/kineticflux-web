import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  FormDialog,
  SaveButton,
  CancelButton,
  Input,
  Field,
  Label,
  Description,
  ErrorMessage,
  Banner,
} from '@/components/ui';
import { useCreateOrg } from '@/api/organizations/useCreateOrg';
import { useAlertStore } from '@/stores/alertStore';
import { EMAIL_PATTERN } from '@/lib/email';
import { messageFor } from '@/lib/httpError';

interface CreateOrgForm {
  name: string;
  slug: string;
  ownerEmail: string;
}

export interface CreateOrgModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateOrgModal(props: CreateOrgModalProps) {
  if (!props.open) return null;
  return <CreateOrgModalInner key="open" {...props} />;
}

function CreateOrgModalInner({ open, onOpenChange }: CreateOrgModalProps) {
  const { t } = useTranslation(['admin', 'errors']);
  const createOrg = useCreateOrg();
  const pushAlert = useAlertStore((s) => s.push);
  const [serverError, setServerError] = useState<string | null>(null);

  const formSchema = z.object({
    name: z.string().min(1, t('common:form.requiredField')),
    // Slug is optional; if provided it must be lowercase, hyphenated.
    slug: z
      .string()
      .optional()
      .refine((s) => !s || /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s), {
        message: t('orgs.create.slugValidation'),
      }),
  });

  const { register, handleSubmit, formState } = useForm<CreateOrgForm>({
    defaultValues: { name: '', slug: '', ownerEmail: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    const parsed = formSchema.safeParse(values);
    if (!parsed.success) {
      setServerError(parsed.error.issues[0]?.message ?? t('orgs.create.invalidForm'));
      return;
    }
    try {
      await createOrg.mutateAsync({
        name: parsed.data.name,
        slug: parsed.data.slug || undefined,
        firstOwnerEmail: values.ownerEmail.trim() || undefined,
      });
      pushAlert({ variant: 'success', title: t('orgs.create.created') });
      onOpenChange(false);
    } catch (e: unknown) {
      // Use the shared messageFor helper so 5xx bodies are never echoed verbatim
      // and the message is localized (web-30-F1).
      setServerError(messageFor(e, t));
    }
  });

  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('organizations.create.title')}
      description={t('orgs.create.description')}
      size="lg"
      footer={
        <>
          <CancelButton
            type="button"
            onClick={() => onOpenChange(false)}
            disabled={createOrg.isPending}
          >
            {t('common:actions.cancel')}
          </CancelButton>
          <SaveButton form="create-org-form" disabled={createOrg.isPending}>
            {createOrg.isPending ? t('orgs.create.creating') : t('orgs.create.createButton')}
          </SaveButton>
        </>
      }
    >
      <form id="create-org-form" onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field>
          <Label htmlFor="org-name">{t('orgs.create.nameLabel')}</Label>
          <Input
            id="org-name"
            autoComplete="off"
            invalid={!!formState.errors.name}
            {...register('name', { required: t('common:form.requiredField') })}
          />
          {formState.errors.name && (
            <ErrorMessage>{formState.errors.name.message}</ErrorMessage>
          )}
        </Field>
        <Field>
          <Label htmlFor="org-slug">{t('orgs.create.slugLabel')}</Label>
          <Input
            id="org-slug"
            autoComplete="off"
            placeholder={t('orgs.create.slugPlaceholder')}
            {...register('slug')}
          />
          {formState.errors.slug && (
            <ErrorMessage>{formState.errors.slug.message}</ErrorMessage>
          )}
        </Field>
        <Field>
          <Label htmlFor="org-owner">{t('orgs.create.ownerLabel')}</Label>
          <Input
            id="org-owner"
            type="email"
            autoComplete="off"
            invalid={!!formState.errors.ownerEmail}
            {...register('ownerEmail', { pattern: { value: EMAIL_PATTERN, message: t('firstOwner.invalidEmail') } })}
          />
          <Description>{t('firstOwner.emailHelp')}</Description>
          {formState.errors.ownerEmail && (
            <ErrorMessage>{formState.errors.ownerEmail.message}</ErrorMessage>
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
