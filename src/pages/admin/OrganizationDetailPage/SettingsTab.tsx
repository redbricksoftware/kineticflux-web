import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { messageFor } from '@/lib/httpError';
import type { KeyboardEvent } from 'react';
import {
  Input,
  Label,
  Field,
  Fieldset,
  FieldGroup,
  SaveButton,
  SecondaryButton,
  DeleteButton,
  PrimaryButton,
  IconButton,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { AssistCard } from './AssistCard';
import { useGetOrg } from '@/api/organizations/useGetOrg';
import { useUpdateOrg } from '@/api/organizations/useUpdateOrg';
import { useDeleteOrg } from '@/api/organizations/useDeleteOrg';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/auth/authStore';

interface SettingsForm {
  name: string;
  slug: string;
  isActive: boolean;
  externalOrgId: string;
}

export interface SettingsTabProps {
  orgId: string;
}

export function SettingsTab({ orgId }: SettingsTabProps) {
  const { t } = useTranslation('admin');
  const { data: org } = useGetOrg(orgId);
  const updateOrg = useUpdateOrg(orgId);
  const deleteOrg = useDeleteOrg(orgId);
  const pushAlert = useAlertStore((s) => s.push);
  const navigate = useNavigate();

  const canDelete = useAuthStore((s) =>
    s.hasPermission(orgId, PermissionENUM.ORGANIZATION_DELETE),
  );

  const [confirmOpen, setConfirmOpen] = useState(false);

  // ── Failure notifications state ──
  const [contactInput, setContactInput] = useState('');
  const [contacts, setContacts] = useState<string[]>([]);
  // PATTERN-RENDERSYNC: sync contacts from the loaded org at render time.
  // Sentinel starts undefined so the first mount-with-data sync is never
  // skipped on react-query cache-hits.
  const [syncedOrgContacts, setSyncedOrgContacts] = useState<string[] | undefined>(undefined);
  if (org && org.flowFailureContacts !== syncedOrgContacts) {
    const incoming = org.flowFailureContacts ?? [];
    setSyncedOrgContacts(incoming);
    setContacts(incoming);
  }

  const { register, handleSubmit, reset, control, formState } = useForm<SettingsForm>({
    defaultValues: { name: '', slug: '', isActive: true, externalOrgId: '' },
  });
  const isActive = useWatch({ control, name: 'isActive' });

  useEffect(() => {
    if (org) reset({ name: org.name, slug: org.slug, isActive: org.isActive, externalOrgId: org.externalOrgId ?? '' });
  }, [org, reset]);

  function addContact() {
    const v = contactInput.trim().toLowerCase();
    if (!v) return;
    // Basic shape-check; real validation happens server-side.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return;
    if (contacts.includes(v)) {
      setContactInput('');
      return;
    }
    setContacts([...contacts, v]);
    setContactInput('');
  }

  function removeContact(email: string) {
    setContacts(contacts.filter((c) => c !== email));
  }

  function onContactKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addContact();
    }
  }

  async function saveContacts() {
    try {
      await updateOrg.mutateAsync({ flowFailureContacts: contacts });
      pushAlert({ variant: 'success', title: t('orgSettings.failureNotif.updated') });
    } catch (e: unknown) {
      pushAlert({ variant: 'error', title: messageFor(e, t) });
    }
  }

  const onSave = handleSubmit(async (values) => {
    if (!org) return;
    const patch: { name?: string; slug?: string; isActive?: boolean; externalOrgId?: string | null } = {};
    if (values.name !== org.name) patch.name = values.name;
    if (values.slug !== org.slug) patch.slug = values.slug;
    if (values.isActive !== org.isActive) patch.isActive = values.isActive;
    const incomingExternal = values.externalOrgId.trim() || null;
    const currentExternal = org.externalOrgId ?? null;
    if (incomingExternal !== currentExternal) patch.externalOrgId = incomingExternal;
    if (Object.keys(patch).length === 0) return;
    try {
      await updateOrg.mutateAsync(patch);
      pushAlert({ variant: 'success', title: t('orgSettings.updated') });
    } catch (e: unknown) {
      pushAlert({ variant: 'error', title: messageFor(e, t) });
    }
  });

  async function onConfirmDelete() {
    try {
      await deleteOrg.mutateAsync();
      pushAlert({ variant: 'success', title: t('orgSettings.deleted') });
      setConfirmOpen(false);
      navigate('/admin/organizations');
    } catch (e: unknown) {
      pushAlert({ variant: 'error', title: messageFor(e, t) });
      setConfirmOpen(false);
    }
  }

  if (!org) {
    return <div className="p-2 text-sm text-muted-fg">{t('orgSettings.saving')}</div>;
  }

  return (
    <div className="space-y-6">
      {/* ── General settings card ── */}
      <div className="rounded-lg border border-border bg-bg shadow-sm">
        <div className="p-6">
          <h3 className="text-lg font-semibold leading-none tracking-tight">{t('orgSettings.title')}</h3>
          <p className="mt-1 text-sm text-muted-fg">{t('orgSettings.description')}</p>
        </div>
        <div className="p-6 pt-0">
          <form onSubmit={onSave} className="space-y-4">
            <Fieldset>
              <FieldGroup>
                <Field>
                  <Label htmlFor="org-name">{t('orgSettings.nameLabel')}</Label>
                  <Input id="org-name" {...register('name', { required: t('common:form.requiredField') })} />
                </Field>
                <Field>
                  <Label htmlFor="org-slug">{t('orgSettings.slugLabel')}</Label>
                  <Input
                    id="org-slug"
                    className="font-mono"
                    {...register('slug', { required: t('common:form.requiredField') })}
                  />
                </Field>
                <Field>
                  <Label htmlFor="org-external-id">{t('orgSettings.externalOrgId.label')}</Label>
                  <Input
                    id="org-external-id"
                    {...register('externalOrgId', { maxLength: 128 })}
                  />
                  <p className="text-xs text-muted-fg">{t('orgSettings.externalOrgId.help')}</p>
                </Field>
              </FieldGroup>
            </Fieldset>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <p className="text-sm font-medium text-fg">{t('orgSettings.activeLabel')}</p>
                <p className="text-xs text-muted-fg">
                  {isActive
                    ? t('orgSettings.activeOn')
                    : t('orgSettings.activeOff')}
                </p>
              </div>
              {/* eslint-disable-next-line no-restricted-syntax -- RHF register() bound checkbox; Headless UI Checkbox onChange(boolean) is incompatible with RHF register()'s event handler */}
              <input
                type="checkbox"
                aria-label={t('orgSettings.activeAriaLabel')}
                className="h-4 w-4"
                {...register('isActive')}
              />
            </div>
            <SaveButton
              type="submit"
              disabled={updateOrg.isPending || !formState.isDirty}
            >
              {updateOrg.isPending ? t('orgSettings.saving') : t('orgSettings.saveChanges')}
            </SaveButton>
          </form>
        </div>
      </div>

      {/* ── Failure notifications card ── */}
      <div className="rounded-lg border border-border bg-bg shadow-sm">
        <div className="p-6">
          <h3 className="text-lg font-semibold leading-none tracking-tight">{t('orgSettings.failureNotif.title')}</h3>
          <p className="mt-1 text-sm text-muted-fg">{t('orgSettings.failureNotif.description')}</p>
        </div>
        <div className="space-y-4 p-6 pt-0">
          <div className="flex flex-wrap gap-1.5">
            {contacts.length === 0 && (
              <span className="text-sm text-muted-fg">
                {t('orgSettings.failureNotif.noRecipients')}
              </span>
            )}
            {contacts.map((c) => (
              <span
                key={c}
                className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs"
              >
                {c}
                <IconButton
                  type="button"
                  aria-label={t('orgSettings.failureNotif.removeAriaLabel', { email: c })}
                  onClick={() => removeContact(c)}
                  className="text-muted-fg hover:text-fg"
                >
                  ×
                </IconButton>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              value={contactInput}
              onChange={(e) => setContactInput(e.target.value)}
              onKeyDown={onContactKeyDown}
              placeholder={t('orgSettings.failureNotif.addPlaceholder')}
            />
            <SecondaryButton type="button" onClick={addContact}>
              {t('orgSettings.failureNotif.addButton')}
            </SecondaryButton>
          </div>
          <PrimaryButton type="button" onClick={() => void saveContacts()} disabled={updateOrg.isPending}>
            {t('orgSettings.failureNotif.saveButton')}
          </PrimaryButton>
        </div>
      </div>

      {/* ── Assist card (platform admins only — renders null otherwise) ── */}
      <AssistCard orgId={orgId} />

      {canDelete && (
        <div className="rounded-lg border border-destructive/20 bg-bg shadow-sm">
          <div className="p-6">
            <h3 className="text-lg font-semibold leading-none tracking-tight text-destructive">{t('orgSettings.dangerZone.title')}</h3>
            <p className="mt-1 text-sm text-muted-fg">{t('orgSettings.dangerZone.description')}</p>
          </div>
          <div className="p-6 pt-0">
            <DeleteButton
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={deleteOrg.isPending}
            >
              {t('orgSettings.dangerZone.deleteButton')}
            </DeleteButton>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t('orgSettings.deleteConfirm.title')}
        description={t('orgSettings.deleteConfirm.description', { name: org.name })}
        confirmLabel={t('orgSettings.deleteConfirm.label')}
        confirmVariant="destructive"
        onConfirm={onConfirmDelete}
        isPending={deleteOrg.isPending}
      />
    </div>
  );
}
