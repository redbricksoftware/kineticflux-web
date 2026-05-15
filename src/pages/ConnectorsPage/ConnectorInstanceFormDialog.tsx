import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConnectorInstanceRowDTO, CreateConnectorInstanceDTO, UpdateConnectorInstanceDTO } from '@/api/connectors';
import type { CatalogConnectorDTO } from '@/api/connectors';
import { ConnectorCategoryENUM, ConnectorStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSecretRefs } from '@/api/secret-refs/useSecretRefs';

const CATEGORY_KEYS: Record<ConnectorCategoryENUM, string> = {
  [ConnectorCategoryENUM.HR_PAYROLL]: 'connectors.category.hrPayroll',
  [ConnectorCategoryENUM.COMMUNICATIONS]: 'connectors.category.communications',
  [ConnectorCategoryENUM.FINANCE]: 'connectors.category.finance',
  [ConnectorCategoryENUM.LLM]: 'connectors.category.llm',
  [ConnectorCategoryENUM.DATA]: 'connectors.category.data',
  [ConnectorCategoryENUM.STORAGE]: 'connectors.category.storage',
  [ConnectorCategoryENUM.DEVTOOLS]: 'connectors.category.devtools',
  [ConnectorCategoryENUM.OTHER]: 'connectors.category.other',
};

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
  const { t } = useTranslation(['settings', 'common']);
  const isEdit = Boolean(editing);

  const [connectorId, setConnectorId] = useState('');
  const [name, setName] = useState('');
  const [secretRefId, setSecretRefId] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState('');

  const { data: secretRefs } = useSecretRefs(orgId);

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
      setError(t('settings:connectors.form.errorNameRequired'));
      return;
    }
    if (!isEdit && !connectorId) {
      setError(t('settings:connectors.form.errorTypeRequired'));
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
      setError(t('settings:connectors.form.errorSaveFailed'));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? t('settings:connectors.form.editTitle') : t('settings:connectors.addConnector')}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="connector-type">{t('settings:connectors.form.typeLabel')}</Label>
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
                <option value="">{t('settings:connectors.form.selectPrompt')}</option>
                {grouped.map(({ category, items }) => (
                  <optgroup key={category} label={t(`settings:${CATEGORY_KEYS[category]}`)}>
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

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="connector-name">{t('common:label.name')}</Label>
            <Input
              id="connector-name"
              placeholder={t('settings:connectors.form.namePlaceholder')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus={!isEdit}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="connector-secret">{t('settings:connectors.form.secretLabel')}</Label>
            <select
              id="connector-secret"
              value={secretRefId}
              onChange={(e) => setSecretRefId(e.target.value)}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">{t('settings:connectors.form.secretNone')}</option>
              {secretRefs?.map((s) => (
                <option key={s.secretRefId} value={s.secretRefId}>
                  {s.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-fg">
              {t('settings:connectors.form.secretHint')}
            </p>
          </div>

          {isEdit && (
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="connector-enabled"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              <Label htmlFor="connector-enabled">{t('common:status.enabled')}</Label>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleClose}>
              {t('common:actions.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('common:actions.saving') : isEdit ? t('settings:connectors.form.saveChanges') : t('settings:connectors.addConnector')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
