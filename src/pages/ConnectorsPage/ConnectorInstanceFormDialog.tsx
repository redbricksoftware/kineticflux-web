import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ConnectorInstanceRowDTO, CreateConnectorInstanceDTO, UpdateConnectorInstanceDTO } from '@/api/connectors';
import type { CatalogConnectorDTO } from '@/api/connectors';
import { ConnectorCategoryENUM, ConnectorStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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

type CreateStep = 'pick' | 'configure' | 'review';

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

  const [step, setStep] = useState<CreateStep>('pick');
  const [connectorId, setConnectorId] = useState('');
  const [name, setName] = useState('');
  const [secretRefId, setSecretRefId] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState('');

  const { data: secretRefs } = useSecretRefs(orgId);

  // React-blessed "reset state on prop change" pattern: compare to previous
  // signature during render, reset all field state in one shot if it changed.
  // Avoids the useEffect + setState anti-pattern flagged by react-hooks/set-state-in-effect.
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const sig = `${editing?.connectorInstanceId ?? 'new'}::${open ? 1 : 0}`;
  const [prevSig, setPrevSig] = useState(sig);
  if (prevSig !== sig) {
    setPrevSig(sig);
    setConnectorId(editing?.connectorId ?? '');
    setName(editing?.name ?? '');
    setSecretRefId(editing?.secretRefId ?? '');
    setEnabled(editing?.enabled ?? true);
    setStep(editing ? 'configure' : 'pick');
    setError('');
  }

  const grouped = groupByCategory(catalog);
  const selectedConnector = catalog.find((c) => c.connectorId === connectorId) ?? null;

  function handleClose() {
    setError('');
    onClose();
  }

  async function handleSubmit() {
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

  const stepHeader = (() => {
    if (isEdit) return null;
    if (step === 'pick') return t('settings:connectors.form.step1of3');
    if (step === 'configure') return t('settings:connectors.form.step2of3');
    return t('settings:connectors.form.step3of3');
  })();

  const canAdvancePick = Boolean(connectorId);
  const canAdvanceConfigure = name.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="flex flex-col gap-0 p-0 overflow-hidden max-w-lg">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-4">
          <DialogTitle>
            {isEdit ? t('settings:connectors.form.editTitle') : t('settings:connectors.addConnector')}
          </DialogTitle>
          {stepHeader && <p className="mt-1 text-xs text-muted-fg">{stepHeader}</p>}
        </DialogHeader>

        <div data-testid="dialog-body" className="flex-1 overflow-y-auto px-6 py-4">
          {/* Edit mode renders the configure body directly. */}
          {isEdit && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label>{t('settings:connectors.form.typeLabel')}</Label>
                <p className="text-sm text-muted-fg">
                  {selectedConnector?.displayName ?? editing?.connectorDisplayName ?? '—'}
                </p>
              </div>
              <ConfigureFields
                name={name}
                onNameChange={setName}
                secretRefId={secretRefId}
                onSecretRefIdChange={setSecretRefId}
                secretRefs={secretRefs}
                showEnabled
                enabled={enabled}
                onEnabledChange={setEnabled}
              />
            </div>
          )}

          {!isEdit && step === 'pick' && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="connector-type">{t('settings:connectors.form.typeLabel')}</Label>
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
            </div>
          )}

          {!isEdit && step === 'configure' && (
            <ConfigureFields
              name={name}
              onNameChange={setName}
              secretRefId={secretRefId}
              onSecretRefIdChange={setSecretRefId}
              secretRefs={secretRefs}
              showEnabled={false}
              enabled={true}
              onEnabledChange={() => undefined}
            />
          )}

          {!isEdit && step === 'review' && (
            <div className="flex flex-col gap-3 text-sm">
              <ReviewRow label={t('settings:connectors.form.typeLabel')} value={selectedConnector?.displayName ?? '—'} />
              <ReviewRow label={t('common:label.name')} value={name || '—'} />
              <p className="text-xs text-muted-fg mt-2">
                {t('settings:connectors.form.reviewPlaceholder')}
              </p>
            </div>
          )}

          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
        </div>

        <div
          data-testid="dialog-footer"
          className="shrink-0 border-t border-border px-6 py-3 flex justify-end gap-2"
        >
          <Button type="button" variant="outline" onClick={handleClose}>
            {t('common:actions.cancel')}
          </Button>

          {isEdit && (
            <Button type="button" onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? t('common:actions.saving') : t('settings:connectors.form.saveChanges')}
            </Button>
          )}

          {!isEdit && step === 'pick' && (
            <Button
              type="button"
              onClick={() => setStep('configure')}
              disabled={!canAdvancePick}
            >
              {t('common:actions.next')}
            </Button>
          )}

          {!isEdit && step === 'configure' && (
            <>
              <Button type="button" variant="outline" onClick={() => setStep('pick')}>
                {t('common:actions.back')}
              </Button>
              <Button
                type="button"
                onClick={() => setStep('review')}
                disabled={!canAdvanceConfigure}
              >
                {t('common:actions.next')}
              </Button>
            </>
          )}

          {!isEdit && step === 'review' && (
            <>
              <Button type="button" variant="outline" onClick={() => setStep('configure')}>
                {t('common:actions.back')}
              </Button>
              <Button type="button" onClick={handleSubmit} disabled={isSubmitting}>
                {isSubmitting ? t('common:actions.saving') : t('settings:connectors.form.createConnector')}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface ConfigureFieldsProps {
  name: string;
  onNameChange: (v: string) => void;
  secretRefId: string;
  onSecretRefIdChange: (v: string) => void;
  secretRefs: ReadonlyArray<{ secretRefId: string; name: string }> | undefined;
  showEnabled: boolean;
  enabled: boolean;
  onEnabledChange: (v: boolean) => void;
}

function ConfigureFields({
  name,
  onNameChange,
  secretRefId,
  onSecretRefIdChange,
  secretRefs,
  showEnabled,
  enabled,
  onEnabledChange,
}: ConfigureFieldsProps) {
  const { t } = useTranslation(['settings', 'common']);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="connector-name">{t('common:label.name')}</Label>
        <Input
          id="connector-name"
          placeholder={t('settings:connectors.form.namePlaceholder')}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          autoFocus
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="connector-secret">{t('settings:connectors.form.secretLabel')}</Label>
        <select
          id="connector-secret"
          value={secretRefId}
          onChange={(e) => onSecretRefIdChange(e.target.value)}
          className="rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">{t('settings:connectors.form.secretNone')}</option>
          {secretRefs?.map((s) => (
            <option key={s.secretRefId} value={s.secretRefId}>
              {s.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-fg">{t('settings:connectors.form.secretHint')}</p>
      </div>

      {showEnabled && (
        <div className="flex items-center gap-3">
          <input
            type="checkbox"
            id="connector-enabled"
            checked={enabled}
            onChange={(e) => onEnabledChange(e.target.checked)}
            className="h-4 w-4 rounded border-input accent-primary"
          />
          <Label htmlFor="connector-enabled">{t('common:status.enabled')}</Label>
        </div>
      )}
    </div>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-border pb-2 last:border-0">
      <span className="text-muted-fg">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
