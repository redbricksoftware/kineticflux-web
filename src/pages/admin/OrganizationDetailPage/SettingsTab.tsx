import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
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
}

export interface SettingsTabProps {
  orgId: string;
}

export function SettingsTab({ orgId }: SettingsTabProps) {
  const { data: org } = useGetOrg(orgId);
  const updateOrg = useUpdateOrg(orgId);
  const deleteOrg = useDeleteOrg(orgId);
  const pushAlert = useAlertStore((s) => s.push);
  const navigate = useNavigate();

  const canDelete = useAuthStore((s) =>
    s.hasPermission(orgId, PermissionENUM.ORGANIZATION_DELETE),
  );

  const [confirmOpen, setConfirmOpen] = useState(false);

  const { register, handleSubmit, reset, control, formState } = useForm<SettingsForm>({
    defaultValues: { name: '', slug: '', isActive: true },
  });
  const isActive = useWatch({ control, name: 'isActive' });

  useEffect(() => {
    if (org) reset({ name: org.name, slug: org.slug, isActive: org.isActive });
  }, [org, reset]);

  const onSave = handleSubmit(async (values) => {
    if (!org) return;
    const patch: { name?: string; slug?: string; isActive?: boolean } = {};
    if (values.name !== org.name) patch.name = values.name;
    if (values.slug !== org.slug) patch.slug = values.slug;
    if (values.isActive !== org.isActive) patch.isActive = values.isActive;
    if (Object.keys(patch).length === 0) return;
    try {
      await updateOrg.mutateAsync(patch);
      pushAlert({ variant: 'success', title: 'Organization updated' });
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Could not update organization';
      pushAlert({ variant: 'error', title: msg });
    }
  });

  async function onConfirmDelete() {
    try {
      await deleteOrg.mutateAsync();
      pushAlert({ variant: 'success', title: 'Organization deleted' });
      setConfirmOpen(false);
      navigate('/admin/organizations');
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Could not delete organization';
      pushAlert({ variant: 'error', title: msg });
      setConfirmOpen(false);
    }
  }

  if (!org) {
    return <div className="p-2 text-sm text-muted-fg">Loading…</div>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Settings</CardTitle>
          <CardDescription>Organization name, slug, and activation status.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="org-name">Name</Label>
              <Input id="org-name" {...register('name', { required: 'Required' })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="org-slug">Slug</Label>
              <Input
                id="org-slug"
                className="font-mono"
                {...register('slug', { required: 'Required' })}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <p className="text-sm font-medium text-fg">Active</p>
                <p className="text-xs text-muted-fg">
                  {isActive
                    ? 'Members can access flows and resources in this organization.'
                    : 'Organization is deactivated; members cannot access it.'}
                </p>
              </div>
              <input
                type="checkbox"
                aria-label="Organization active"
                className="h-4 w-4"
                {...register('isActive')}
              />
            </div>
            <Button
              type="submit"
              disabled={updateOrg.isPending || !formState.isDirty}
            >
              {updateOrg.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {canDelete && (
        <Card className="border-red-200">
          <CardHeader>
            <CardTitle className="text-red-900">Danger zone</CardTitle>
            <CardDescription>
              Deleting an organization soft-deletes it. Members will lose access immediately.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirmOpen(true)}
              disabled={deleteOrg.isPending}
            >
              Delete organization
            </Button>
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete organization?"
        description={`This will deactivate "${org.name}" and revoke member access. This action can be reversed by reactivating the organization.`}
        confirmLabel="Delete"
        confirmVariant="destructive"
        onConfirm={onConfirmDelete}
        isPending={deleteOrg.isPending}
      />
    </div>
  );
}
