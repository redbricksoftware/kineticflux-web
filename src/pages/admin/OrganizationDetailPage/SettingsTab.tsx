import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { KeyboardEvent } from 'react';
import {
  Input,
  Label,
  Field,
  Fieldset,
  FieldGroup,
  ErrorMessage,
  SaveButton,
  SecondaryButton,
  DeleteButton,
  PrimaryButton,
  IconButton,
  UnsavedWork,
} from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { AssistCard } from './AssistCard';
import { useGetOrg } from '@/api/organizations/useGetOrg';
import { useUpdateOrg } from '@/api/organizations/useUpdateOrg';
import type { OrganizationDetail } from '@/api/organizations/types';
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

function formValuesOf(org: OrganizationDetail): SettingsForm {
  return { name: org.name, slug: org.slug, isActive: org.isActive, externalOrgId: org.externalOrgId ?? '' };
}

export function SettingsTab({ orgId }: SettingsTabProps) {
  const { t } = useTranslation('admin');
  const { data: org } = useGetOrg(orgId);
  // Two independent update mutations so each form's "saving" state reflects
  // ONLY its own in-flight request. Sharing one useUpdateOrg coupled the two
  // buttons — saving contacts disabled/relabelled the General button and vice
  // versa (finding settingstab-1-4).
  const updateOrgGeneral = useUpdateOrg(orgId);
  const updateOrgContacts = useUpdateOrg(orgId);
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
  // Tracks whether the user has made local chip edits that aren't saved yet.
  // Set on add/remove, cleared after a successful save. Used to dirty-guard the
  // render-time server sync below (finding settingstab-1-6).
  const [contactsDirty, setContactsDirty] = useState(false);
  // PATTERN-RENDERSYNC: sync contacts from the loaded org at render time.
  // Sentinel starts undefined so the first mount-with-data sync is never
  // skipped on react-query cache-hits. We store the RAW org.flowFailureContacts
  // reference (not the `?? []` fallback) so the sentinel is reference-stable
  // even when the field is undefined — otherwise a fresh `[]` each render would
  // never equal the stored sentinel and loop forever.
  const [syncedOrgContacts, setSyncedOrgContacts] = useState<string[] | undefined>(undefined);
  if (org && org.flowFailureContacts !== syncedOrgContacts) {
    // A new array reference means react-query handed us fresh data (initial
    // load, a background refetch, or a post-save invalidation). Advance the
    // sentinel every time so this block can never loop. Only RE-SEED the local
    // chips when the user has no unsaved edits — otherwise a background refetch
    // would clobber chips the user just added but hasn't saved yet.
    setSyncedOrgContacts(org.flowFailureContacts);
    if (!contactsDirty) setContacts(org.flowFailureContacts ?? []);
  }

  const { register, handleSubmit, reset, control, formState } = useForm<SettingsForm>({
    defaultValues: { name: '', slug: '', isActive: true, externalOrgId: '' },
  });
  const isActive = useWatch({ control, name: 'isActive' });

  useEffect(() => {
    // What is typed and not saved stays: any refetch can bring a new org, also the one after saving the recipients.
    if (org) reset(formValuesOf(org), { keepDirtyValues: true, keepDirty: true });
  }, [org, reset]);

  function addContact() {
    const v = contactInput.trim().toLowerCase();
    if (!v) return;
    // Basic shape-check; real validation happens server-side. Give explicit
    // feedback on rejection so the typed value doesn't silently vanish
    // (finding settingstab-1-7). Keep the input on an invalid address so the
    // user can correct it; clear it on a duplicate (the email is already a chip).
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) {
      pushAlert({ variant: 'error', title: t('orgSettings.failureNotif.invalidEmail') });
      return;
    }
    if (contacts.includes(v)) {
      pushAlert({ variant: 'warning', title: t('orgSettings.failureNotif.duplicate', { email: v }) });
      setContactInput('');
      return;
    }
    setContacts([...contacts, v]);
    setContactsDirty(true);
    setContactInput('');
  }

  function removeContact(email: string) {
    setContacts(contacts.filter((c) => c !== email));
    setContactsDirty(true);
  }

  function onContactKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addContact();
    }
  }

  async function saveContacts() {
    try {
      await updateOrgContacts.mutateAsync({ flowFailureContacts: contacts });
      // Saved — the server value is now authoritative, so let the render-time
      // sync re-seed on the invalidation refetch (accepts server canonicalization).
      setContactsDirty(false);
      pushAlert({ variant: 'success', title: t('orgSettings.failureNotif.updated') });
    } catch {
      // The error toast is emitted exactly once by the global MutationCache.onError
      // sink (queryClient.ts) — pushing one here too would double-toast
      // (finding settingstab-1-1). Swallow so the rejected mutateAsync doesn't
      // surface as an unhandled rejection.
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
      reset(formValuesOf(await updateOrgGeneral.mutateAsync(patch)));
      pushAlert({ variant: 'success', title: t('orgSettings.updated') });
    } catch {
      // Error toast owned by the global MutationCache.onError sink — see
      // saveContacts (finding settingstab-1-1). Swallow the rejection here.
    }
  });

  async function onConfirmDelete() {
    try {
      await deleteOrg.mutateAsync();
      pushAlert({ variant: 'success', title: t('orgSettings.deleted') });
      setConfirmOpen(false);
      navigate('/admin/organizations');
    } catch {
      // Error toast owned by the global MutationCache.onError sink (finding
      // settingstab-1-1). We still close the dialog as non-toast cleanup.
      setConfirmOpen(false);
    }
  }

  if (!org) {
    return <div className="p-2 text-sm text-muted-fg">{t('orgSettings.loading')}</div>;
  }

  return (
    <div className="space-y-6">
      <UnsavedWork active={formState.isDirty || contactsDirty || contactInput !== ''} />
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
                  <Input
                    id="org-name"
                    invalid={!!formState.errors.name}
                    {...register('name', { required: t('common:form.requiredField') })}
                  />
                  {formState.errors.name && (
                    <ErrorMessage>{formState.errors.name.message}</ErrorMessage>
                  )}
                </Field>
                <Field>
                  <Label htmlFor="org-slug">{t('orgSettings.slugLabel')}</Label>
                  <Input
                    id="org-slug"
                    className="font-mono"
                    invalid={!!formState.errors.slug}
                    {...register('slug', { required: t('common:form.requiredField') })}
                  />
                  {formState.errors.slug && (
                    <ErrorMessage>{formState.errors.slug.message}</ErrorMessage>
                  )}
                </Field>
                <Field>
                  <Label htmlFor="org-external-id">{t('orgSettings.externalOrgId.label')}</Label>
                  <Input
                    id="org-external-id"
                    invalid={!!formState.errors.externalOrgId}
                    {...register('externalOrgId', {
                      maxLength: { value: 128, message: t('orgSettings.externalOrgId.tooLong') },
                    })}
                  />
                  {formState.errors.externalOrgId && (
                    <ErrorMessage>{formState.errors.externalOrgId.message}</ErrorMessage>
                  )}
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
              disabled={updateOrgGeneral.isPending || !formState.isDirty}
            >
              {updateOrgGeneral.isPending ? t('orgSettings.saving') : t('orgSettings.saveChanges')}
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
          <PrimaryButton type="button" onClick={() => void saveContacts()} disabled={updateOrgContacts.isPending}>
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
