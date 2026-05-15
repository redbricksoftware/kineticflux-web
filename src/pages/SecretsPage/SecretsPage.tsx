import { useState } from 'react';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SecretKindENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { useSecretRefs, useCreateSecretRef, useDeleteSecretRef } from '@/api/secret-refs/useSecretRefs';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

const KIND_TRANSLATION_KEYS: Record<SecretKindENUM, string> = {
  [SecretKindENUM.API_KEY]: 'secrets.kind.apiKey',
  [SecretKindENUM.OAUTH_TOKEN]: 'secrets.kind.oauthToken',
  [SecretKindENUM.DB_PASSWORD]: 'secrets.kind.dbPassword',
  [SecretKindENUM.WEBHOOK_SECRET]: 'secrets.kind.webhookSecret',
  [SecretKindENUM.POLLING_SECRET]: 'secrets.kind.pollingSecret',
  [SecretKindENUM.GENERIC]: 'secrets.kind.generic',
};

function formatDate(d: unknown): string {
  if (!d) return '—';
  const date = new Date(d as string);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

interface AddSecretModalProps {
  open: boolean;
  orgId: string;
  onClose: () => void;
}

function AddSecretModal({ open, orgId, onClose }: AddSecretModalProps) {
  const { t } = useTranslation(['settings', 'common']);
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [kind, setKind] = useState<SecretKindENUM>(SecretKindENUM.API_KEY);
  const [error, setError] = useState('');

  const create = useCreateSecretRef(orgId);

  function handleClose() {
    setName('');
    setValue('');
    setKind(SecretKindENUM.API_KEY);
    setError('');
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError(t('settings:secrets.create.errorNameRequired')); return; }
    if (!value.trim()) { setError(t('settings:secrets.create.errorValueRequired')); return; }
    setError('');
    try {
      await create.mutateAsync({ name: name.trim(), value: value.trim(), kind });
      handleClose();
    } catch {
      setError(t('settings:secrets.create.errorSaveFailed'));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('settings:secrets.create.title')}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="secret-name">{t('settings:secrets.create.nameLabel')}</Label>
            <Input
              id="secret-name"
              placeholder={t('settings:secrets.create.namePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="secret-kind">{t('settings:secrets.list.column.kind')}</Label>
            <select
              id="secret-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as SecretKindENUM)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {Object.values(SecretKindENUM).map((k) => (
                <option key={k} value={k}>{t(`settings:${KIND_TRANSLATION_KEYS[k]}`)}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="secret-value">{t('settings:secrets.create.valueLabel')}</Label>
            <Input
              id="secret-value"
              type="password"
              placeholder={t('settings:secrets.create.valuePlaceholder')}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoComplete="new-password"
              spellCheck={false}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? t('common:actions.saving') : t('common:actions.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SecretsPage() {
  const { t } = useTranslation(['settings', 'common']);
  const orgId = useAuthStore(
    (s) => s.userPermissions.find((p) => p.organizationId !== null)?.organizationId ?? '',
  );
  const { data: secrets, isLoading } = useSecretRefs(orgId);
  const deleteRef = useDeleteSecretRef(orgId);

  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  return (
    <div>
      <PageHeader
        title={t('settings:secrets.page.title')}
        subtitle={t('settings:secrets.page.description')}
        action={
          <Button onClick={() => setAddOpen(true)} size="sm">
            <Plus size={14} className="mr-1.5" />
            {t('settings:secrets.list.newSecret')}
          </Button>
        }
      />

      {isLoading && (
        <p className="text-sm text-muted-foreground mt-6">{t('common:status.loading')}</p>
      )}

      {!isLoading && (!secrets || secrets.length === 0) && (
        <div className="mt-12 flex flex-col items-center gap-3 text-muted-foreground">
          <KeyRound size={32} strokeWidth={1.5} />
          <p className="text-sm">{t('settings:secrets.list.empty.description')}</p>
        </div>
      )}

      {secrets && secrets.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:secrets.list.column.name')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:secrets.list.column.kind')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('settings:secrets.create.valueLabel')}</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">{t('common:label.created')}</th>
                <th className="px-4 py-2.5" aria-label={t('common:label.actions')} />
              </tr>
            </thead>
            <tbody>
              {secrets.map((s) => (
                <tr key={s.secretRefId} className="border-b border-border last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-xs">{s.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{t(`settings:${KIND_TRANSLATION_KEYS[s.kind] ?? 'secrets.kind.generic'}`)}</td>
                  <td className="px-4 py-3 text-muted-foreground font-mono text-xs">
                    <span title={s.vaultPath}>••••••••</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDate((s as unknown as Record<string, unknown>).createdAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      aria-label={t('common:actions.delete') + ' ' + s.name}
                      onClick={() => setDeleteTarget({ id: s.secretRefId, name: s.name })}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AddSecretModal open={addOpen} orgId={orgId} onClose={() => setAddOpen(false)} />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title={t('settings:secrets.delete.title')}
        description={t('settings:secrets.delete.confirm', { name: deleteTarget?.name ?? '' })}
        confirmLabel={t('common:actions.delete')}
        confirmVariant="destructive"
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteRef.mutateAsync(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        isPending={deleteRef.isPending}
      />
    </div>
  );
}
