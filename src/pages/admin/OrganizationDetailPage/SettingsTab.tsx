import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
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

  useEffect(() => {
    if (org) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setContacts(org.flowFailureContacts ?? []);
    }
  }, [org]);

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
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('orgSettings.failureNotif.couldNotUpdate');
      pushAlert({ variant: 'error', title: msg });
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
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('orgSettings.couldNotUpdate');
      pushAlert({ variant: 'error', title: msg });
    }
  });

  async function onConfirmDelete() {
    try {
      await deleteOrg.mutateAsync();
      pushAlert({ variant: 'success', title: t('orgSettings.deleted') });
      setConfirmOpen(false);
      navigate('/admin/organizations');
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('orgSettings.couldNotDelete');
      pushAlert({ variant: 'error', title: msg });
      setConfirmOpen(false);
    }
  }

  if (!org) {
    return <div className="p-2 text-sm text-muted-fg">{t('orgSettings.saving')}</div>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('orgSettings.title')}</CardTitle>
          <CardDescription>{t('orgSettings.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="org-name">{t('orgSettings.nameLabel')}</Label>
              <Input id="org-name" {...register('name', { required: t('common:form.requiredField') })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-slug">{t('orgSettings.slugLabel')}</Label>
              <Input
                id="org-slug"
                className="font-mono"
                {...register('slug', { required: t('common:form.requiredField') })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-external-id">{t('orgSettings.externalOrgId.label')}</Label>
              <Input
                id="org-external-id"
                {...register('externalOrgId', { maxLength: 128 })}
              />
              <p className="text-xs text-muted-fg">{t('orgSettings.externalOrgId.help')}</p>
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <p className="text-sm font-medium text-fg">{t('orgSettings.activeLabel')}</p>
                <p className="text-xs text-muted-fg">
                  {isActive
                    ? t('orgSettings.activeOn')
                    : t('orgSettings.activeOff')}
                </p>
              </div>
              <input
                type="checkbox"
                aria-label={t('orgSettings.activeAriaLabel')}
                className="h-4 w-4"
                {...register('isActive')}
              />
            </div>
            <Button
              type="submit"
              disabled={updateOrg.isPending || !formState.isDirty}
            >
              {updateOrg.isPending ? t('orgSettings.saving') : t('orgSettings.saveChanges')}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* ── Failure notifications card ── */}
      <Card>
        <CardHeader>
          <CardTitle>{t('orgSettings.failureNotif.title')}</CardTitle>
          <CardDescription>
            {t('orgSettings.failureNotif.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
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
                <button
                  type="button"
                  aria-label={t('orgSettings.failureNotif.removeAriaLabel', { email: c })}
                  onClick={() => removeContact(c)}
                  className="text-muted-fg hover:text-fg"
                >
                  ×
                </button>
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
            <Button type="button" variant="outline" onClick={addContact}>
              {t('orgSettings.failureNotif.addButton')}
            </Button>
          </div>
          <Button type="button" onClick={() => void saveContacts()} disabled={updateOrg.isPending}>
            {t('orgSettings.failureNotif.saveButton')}
          </Button>
        </CardContent>
      </Card>

      {canDelete && (
        <Card className="border-red-200">
          <CardHeader>
            <CardTitle className="text-red-900">{t('orgSettings.dangerZone.title')}</CardTitle>
            <CardDescription>
              {t('orgSettings.dangerZone.description')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirmOpen(true)}
              disabled={deleteOrg.isPending}
            >
              {t('orgSettings.dangerZone.deleteButton')}
            </Button>
          </CardContent>
        </Card>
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
