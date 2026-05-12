import { useState } from 'react';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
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

const KIND_LABELS: Record<SecretKindENUM, string> = {
  [SecretKindENUM.API_KEY]: 'API Key',
  [SecretKindENUM.OAUTH_TOKEN]: 'OAuth Token',
  [SecretKindENUM.DB_PASSWORD]: 'DB Password',
  [SecretKindENUM.WEBHOOK_SECRET]: 'Webhook Secret',
  [SecretKindENUM.POLLING_SECRET]: 'Polling Secret',
  [SecretKindENUM.GENERIC]: 'Generic',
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
    if (!name.trim()) { setError('Name is required.'); return; }
    if (!value.trim()) { setError('Value is required.'); return; }
    setError('');
    try {
      await create.mutateAsync({ name: name.trim(), value: value.trim(), kind });
      handleClose();
    } catch {
      setError('Failed to save secret. Check the name is unique and try again.');
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Secret</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="secret-name">Name</Label>
            <Input
              id="secret-name"
              placeholder="e.g. OPENAI_API_KEY"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="secret-kind">Kind</Label>
            <select
              id="secret-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as SecretKindENUM)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {Object.values(SecretKindENUM).map((k) => (
                <option key={k} value={k}>{KIND_LABELS[k]}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="secret-value">Value</Label>
            <Input
              id="secret-value"
              type="password"
              placeholder="Paste secret value"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoComplete="new-password"
              spellCheck={false}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>Cancel</Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SecretsPage() {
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
        title="Secrets"
        subtitle="Manage secret values referenced in your flows."
        action={
          <Button onClick={() => setAddOpen(true)} size="sm">
            <Plus size={14} className="mr-1.5" />
            Add Secret
          </Button>
        }
      />

      {isLoading && (
        <p className="text-sm text-muted-foreground mt-6">Loading…</p>
      )}

      {!isLoading && (!secrets || secrets.length === 0) && (
        <div className="mt-12 flex flex-col items-center gap-3 text-muted-foreground">
          <KeyRound size={32} strokeWidth={1.5} />
          <p className="text-sm">No secrets yet. Add one to get started.</p>
        </div>
      )}

      {secrets && secrets.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Name</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Kind</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Value</th>
                <th className="px-4 py-2.5 text-left font-medium text-muted-foreground">Created</th>
                <th className="px-4 py-2.5" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {secrets.map((s) => (
                <tr key={s.secretRefId} className="border-b border-border last:border-0 hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-xs">{s.name}</td>
                  <td className="px-4 py-3 text-muted-foreground">{KIND_LABELS[s.kind] ?? s.kind}</td>
                  <td className="px-4 py-3 text-muted-foreground font-mono text-xs">
                    <span title={s.vaultPath}>••••••••</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDate((s as unknown as Record<string, unknown>).createdAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      aria-label={`Delete ${s.name}`}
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
        title="Delete secret"
        description={`Delete "${deleteTarget?.name}"? Flows that reference this secret will fail until they are updated.`}
        confirmLabel="Delete"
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
