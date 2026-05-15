import { useState, useEffect } from 'react';
import type { ConnectorInstanceRowDTO, CreateConnectorInstanceDTO, UpdateConnectorInstanceDTO } from '@/api/connectors';
import type { CatalogConnectorDTO } from '@/api/connectors';
import { ConnectorCategoryENUM, ConnectorStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSecretRefs } from '@/api/secret-refs/useSecretRefs';

const CATEGORY_LABELS: Record<ConnectorCategoryENUM, string> = {
  [ConnectorCategoryENUM.HR_PAYROLL]: 'HR & Payroll',
  [ConnectorCategoryENUM.COMMUNICATIONS]: 'Communications',
  [ConnectorCategoryENUM.FINANCE]: 'Finance',
  [ConnectorCategoryENUM.LLM]: 'LLM',
  [ConnectorCategoryENUM.DATA]: 'Data',
  [ConnectorCategoryENUM.STORAGE]: 'Storage',
  [ConnectorCategoryENUM.DEVTOOLS]: 'Dev Tools',
  [ConnectorCategoryENUM.OTHER]: 'Other',
};

// Group connectors by category, filtering out deprecated and system vendor
function groupByCategory(
  connectors: CatalogConnectorDTO[],
): Array<{ category: ConnectorCategoryENUM; items: CatalogConnectorDTO[] }> {
  const visible = connectors.filter(
    (c) => c.vendor !== 'system' && c.status !== ConnectorStatusENUM.DEPRECATED,
  );
  const map = new Map<ConnectorCategoryENUM, CatalogConnectorDTO[]>();
  for (const c of visible) {
    const bucket = map.get(c.category) ?? [];
    bucket.push(c);
    map.set(c.category, bucket);
  }
  return Array.from(map.entries()).map(([category, items]) => ({ category, items }));
}

interface ConnectorInstanceFormDialogProps {
  open: boolean;
  orgId: string;
  catalog: CatalogConnectorDTO[];
  /** When provided, the dialog is in edit mode. */
  editing?: ConnectorInstanceRowDTO | null;
  isSubmitting: boolean;
  onClose: () => void;
  onCreate: (dto: CreateConnectorInstanceDTO) => Promise<void>;
  onUpdate: (connectorInstanceId: string, dto: UpdateConnectorInstanceDTO) => Promise<void>;
}

export function ConnectorInstanceFormDialog({
  open,
  orgId,
  catalog,
  editing,
  isSubmitting,
  onClose,
  onCreate,
  onUpdate,
}: ConnectorInstanceFormDialogProps) {
  const isEdit = Boolean(editing);

  const [connectorId, setConnectorId] = useState('');
  const [name, setName] = useState('');
  const [secretRefId, setSecretRefId] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState('');

  const { data: secretRefs } = useSecretRefs(orgId);

  // Pre-fill from editing target
  useEffect(() => {
    if (editing) {
      setConnectorId(editing.connectorId);
      setName(editing.name);
      setSecretRefId(editing.secretRefId ?? '');
      setEnabled(editing.enabled);
    } else {
      setConnectorId('');
      setName('');
      setSecretRefId('');
      setEnabled(true);
    }
    setError('');
  }, [editing, open]);

  const grouped = groupByCategory(catalog);

  const selectedConnector = catalog.find((c) => c.connectorId === connectorId) ?? null;

  function handleClose() {
    setError('');
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required.');
      return;
    }
    if (!isEdit && !connectorId) {
      setError('Connector type is required.');
      return;
    }
    setError('');

    try {
      if (isEdit && editing) {
        const dto: UpdateConnectorInstanceDTO = {
          name: name.trim(),
          secretRefId: secretRefId || undefined,
          enabled,
        };
        await onUpdate(editing.connectorInstanceId, dto);
      } else {
        const dto: CreateConnectorInstanceDTO = {
          connectorId,
          name: name.trim(),
          secretRefId: secretRefId || undefined,
        };
        await onCreate(dto);
      }
      handleClose();
    } catch {
      setError('Failed to save connector. Check the name is unique and try again.');
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Edit Connector' : 'Add Connector'}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Connector type — only selectable on create */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="connector-type">Type</Label>
            {isEdit ? (
              <p className="text-sm text-muted-fg">
                {selectedConnector?.displayName ?? editing?.connectorDisplayName ?? '—'}
              </p>
            ) : (
              <select
                id="connector-type"
                value={connectorId}
                onChange={(e) => setConnectorId(e.target.value)}
                className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                required
              >
                <option value="">Select a connector…</option>
                {grouped.map(({ category, items }) => (
                  <optgroup key={category} label={CATEGORY_LABELS[category]}>
                    {items.map((c) => (
                      <option key={c.connectorId} value={c.connectorId}>
                        {c.displayName}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            )}
          </div>

          {/* Instance name */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="connector-name">Name</Label>
            <Input
              id="connector-name"
              placeholder="e.g. Production Slack"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus={!isEdit}
            />
          </div>

          {/* Secret ref */}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="connector-secret">Secret (optional)</Label>
            <select
              id="connector-secret"
              value={secretRefId}
              onChange={(e) => setSecretRefId(e.target.value)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">None</option>
              {secretRefs?.map((s) => (
                <option key={s.secretRefId} value={s.secretRefId}>
                  {s.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-fg">
              Link an existing secret that holds the auth credentials for this connector.
            </p>
          </div>

          {/* Enabled toggle — only in edit mode */}
          {isEdit && (
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="connector-enabled"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              <Label htmlFor="connector-enabled">Enabled</Label>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Connector'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
