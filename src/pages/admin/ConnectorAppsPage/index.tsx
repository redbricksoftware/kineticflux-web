import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useConnectorApps,
  useDeleteConnectorApp,
  useUpsertConnectorApp,
  type ConnectorAppRow,
  type UpsertConnectorOauthAppDTO,
} from '@/api/connectorApps';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  ConfirmDialog,
  Input,
  Field,
  Label,
  ErrorMessage,
  EmptyState,
  LoadingState,
  ErrorState,
  RefreshFailed,
  EditsOf,
} from '@/components/ui';
import { ConnectorAppCard } from './ConnectorAppCard';

/** Mirrors the vendor-slug rule svc enforces on `PUT /admin/connector-apps/:vendor`. */
const VENDOR_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

function draftRow(vendor: string): ConnectorAppRow {
  return {
    vendor,
    clientId: null,
    redirectUri: null,
    config: null,
    enabled: true,
    hasClientSecret: false,
    hasSigningSecret: false,
    updatedAt: null,
    updatedByUserId: null,
  };
}

export function ConnectorAppsPage() {
  const { t } = useTranslation(['admin', 'common']);
  const apps = useConnectorApps();
  const upsert = useUpsertConnectorApp();
  const remove = useDeleteConnectorApp();
  const push = useAlertStore((s) => s.push);

  const [newVendor, setNewVendor] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  // Vendors added locally but never written. Keeping them client-side means a
  // typo'd slug costs nothing — no empty row is created server-side until the
  // admin actually fills the form in and saves.
  const [draftVendors, setDraftVendors] = useState<string[]>([]);
  const [savingVendor, setSavingVendor] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const fetched = apps.data;
  // Memoized so each draft row keeps a STABLE identity across renders: the card
  // re-syncs its inputs whenever its `app` prop is a new reference, and a row
  // rebuilt every render would reset the form on every keystroke.
  const rows = useMemo((): Array<{ app: ConnectorAppRow; isDraft: boolean }> => {
    const saved = fetched ?? [];
    const known = new Set(saved.map((a) => a.vendor));
    const drafts = draftVendors.filter((v) => !known.has(v)).map(draftRow);
    return [...saved.map((app) => ({ app, isDraft: false })), ...drafts.map((app) => ({ app, isDraft: true }))].sort(
      (a, b) => a.app.vendor.localeCompare(b.app.vendor),
    );
  }, [fetched, draftVendors]);

  function addVendor() {
    const vendor = newVendor.trim();
    if (!VENDOR_RE.test(vendor)) {
      setAddError(t('connectorApps.invalidVendor'));
      return;
    }
    if (rows.some((r) => r.app.vendor === vendor)) {
      setAddError(t('connectorApps.duplicateVendor'));
      return;
    }
    setDraftVendors((prev) => [...prev, vendor]);
    setNewVendor('');
    setAddError(null);
  }

  function discardDraft(vendor: string) {
    setDraftVendors((prev) => prev.filter((v) => v !== vendor));
  }

  async function saveVendor(vendor: string, body: UpsertConnectorOauthAppDTO): Promise<boolean> {
    setSavingVendor(vendor);
    try {
      await upsert.mutateAsync({ vendor, body });
      // The saved row now comes from the list cache (written from the PUT
      // response), so the local draft entry must go or a later delete would
      // resurrect a phantom draft card for the same vendor.
      discardDraft(vendor);
      push({ variant: 'success', title: t('connectorApps.updated', { vendor }) });
      return true;
    } catch (err: unknown) {
      push({ variant: 'error', title: t('connectorApps.saveFailed', { vendor }), description: messageFor(err, t) });
      return false;
    } finally {
      setSavingVendor(null);
    }
  }

  async function confirmDelete() {
    const vendor = deleteTarget;
    setDeleteTarget(null);
    if (!vendor) return;
    try {
      await remove.mutateAsync(vendor);
      push({ variant: 'success', title: t('connectorApps.deleted', { vendor }) });
    } catch (err: unknown) {
      push({ variant: 'error', title: t('connectorApps.deleteFailed', { vendor }), description: messageFor(err, t) });
    }
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title={t('connectorApps.title')}
        description={t('connectorApps.subtitle')}
      />

      <div className="flex max-w-2xl items-end gap-3">
        <Field className="flex-1">
          <Label htmlFor="new-vendor">{t('connectorApps.addVendorLabel')}</Label>
          <Input
            id="new-vendor"
            data-testid="new-vendor-input"
            type="text"
            autoComplete="off"
            value={newVendor}
            onChange={(e) => {
              setNewVendor(e.target.value);
              setAddError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addVendor();
              }
            }}
            placeholder={t('connectorApps.addVendorPlaceholder')}
          />
          {addError && <ErrorMessage data-testid="new-vendor-error">{addError}</ErrorMessage>}
        </Field>
        <PrimaryButton type="button" onClick={addVendor}>
          {t('connectorApps.addVendorButton')}
        </PrimaryButton>
      </div>
      <p data-testid="runtime-wired-note" className="max-w-2xl text-sm text-muted-fg">
        {t('connectorApps.runtimeWiredNote')}
      </p>

      <RefreshFailed query={apps} />
      {apps.isLoading ? (
        <LoadingState label={t('connectorApps.loading')} />
      ) : apps.isError && !apps.data ? (
        <ErrorState
          title={t('connectorApps.failedToLoad')}
          action={
            <SecondaryButton type="button" onClick={() => void apps.refetch()}>
              {t('common:actions.retry')}
            </SecondaryButton>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState title={t('connectorApps.empty')} />
      ) : (
        <div className="flex flex-col gap-4">
          {rows.map(({ app, isDraft }) => (
            <EditsOf key={app.vendor} query={apps}>
              <ConnectorAppCard
                app={app}
                isDraft={isDraft}
                busy={savingVendor === app.vendor}
                onSave={saveVendor}
                onDelete={(target) => setDeleteTarget(target)}
                onDiscardDraft={discardDraft}
              />
            </EditsOf>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
        title={t('connectorApps.deleteConfirm.title')}
        description={t('connectorApps.deleteConfirm.description', { vendor: deleteTarget ?? '' })}
        confirmLabel={t('connectorApps.deleteButton')}
        cancelLabel={t('common:actions.cancel')}
        danger
        busy={remove.isPending}
      />
    </div>
  );
}
