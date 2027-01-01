import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ConnectorInstanceRowDTO } from '@/api/connectors';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { PrimaryButton } from '@/components/ui';
import { ConnectorInstanceCombobox } from './ConnectorInstanceCombobox';
import { CredentialModal } from './CredentialModal';
import { noConnectionLabelFor } from './noConnectionLabel';
import { getConnectorVendorLabel, supportsInCanvasCreate as resolveSupportsInCanvasCreate } from './supportsInCanvasCreate';

export interface ConnectorInstanceVertex {
  nodeId: string;
  label: string;
  currentInstanceId: string;
  optional?: boolean;
}

interface ConnectorInstanceSelectionSectionProps {
  vendor: string;
  /** Canonical vendor display name from the manifest registry (e.g. "Slack").
   *  When provided, takes precedence over the inline getConnectorLabel heuristic.
   *  Resolves the TODO at the previous call site: derive from manifest, not an
   *  inline allowlist. */
  vendorDisplayName?: string;
  /**
   * CatalogConnectorDTO.supportsInCanvasCreate for this vendor (WEB-QUAL-004),
   * when the caller has catalog data loaded. Undefined means "not available yet"
   * (svc's ConnectorCatalogService does not populate this field yet — see the
   * shared-dto fix note on Connector.supportsInCanvasCreate) and falls back to
   * the legacy hardcoded allowlist below so behavior is unchanged until that
   * svc-side population lands.
   */
  supportsInCanvasCreate?: boolean;
  vertices: ReadonlyArray<ConnectorInstanceVertex>;
  availableInstances: ReadonlyArray<ConnectorInstanceRowDTO>;
  instancesLoading: boolean;
  readOnly: boolean;
  onAssignAll: (vendor: string, connectorInstanceId: string) => void;
  onAssignVertex: (vendor: string, nodeId: string, connectorInstanceId: string) => void;
}

type ModalState =
  | { open: false }
  /** `nodeId`: the step whose picker it was opened from. Without one the new connection is for all. */
  | { open: true; mode: 'create'; nodeId?: string }
  | { open: true; mode: 'edit'; instanceId: string };

export function ConnectorInstanceSelectionSection({
  vendor,
  vendorDisplayName,
  supportsInCanvasCreate: supportsInCanvasCreateFromCatalog,
  vertices,
  availableInstances,
  instancesLoading,
  readOnly,
  onAssignAll,
  onAssignVertex,
}: ConnectorInstanceSelectionSectionProps) {
  const { t } = useTranslation(['canvas', 'settings']);
  const orgId = useActiveOrgId();
  const connectorsHref = orgId ? `/organizations/${orgId}/settings/connectors` : '/settings/connectors';
  const usable = availableInstances.filter((i) => i.enabled);
  const multiVertex = vertices.length > 1;
  // Heuristic when not splitting: the assignment is whatever the first vertex
  // points at. The slide-out keeps everything in sync via onAssignAll.
  const currentSelection = vertices[0]?.currentInstanceId ?? '';
  const vendorLabel = getConnectorVendorLabel(vendor, vendorDisplayName);
  const supportsInCanvasCreate = resolveSupportsInCanvasCreate(vendor, supportsInCanvasCreateFromCatalog);

  const [modalState, setModalState] = useState<ModalState>({ open: false });
  // Default to assign-all even when multi-vertex. Opt-in to per-vertex rows
  // via the toggle below.
  const [split, setSplit] = useState(false);

  const openCreate = (nodeId?: string) => setModalState({ open: true, mode: 'create', nodeId });
  const openEdit = (instanceId: string) =>
    setModalState({ open: true, mode: 'edit', instanceId });
  const closeModal = () => setModalState({ open: false });

  return (
    <section className="rounded-md border border-border bg-background">
      <div className="border-b border-border px-3 py-2">
        <h3 className="text-sm font-medium">{vendorLabel}</h3>
        <p className="text-[11px] text-muted-fg">
          {t('canvas:auth.nodeCount', { count: vertices.length })}
        </p>
      </div>
      <div className="space-y-2 p-2">
        {instancesLoading && (
          <p className="text-[11px] text-muted-fg">{t('canvas:auth.instances.loading')}</p>
        )}

        {!instancesLoading && usable.length === 0 && (
          <div className="space-y-1">
            <p className="text-[11px] text-muted-fg">{t('canvas:auth.instances.emptyHint')}</p>
            {supportsInCanvasCreate ? (
              <>
                <PrimaryButton
                  type="button"
                  disabled={readOnly}
                  onClick={() => openCreate()}
                >
                  {`+ ${t('canvas:auth.instances.createCta', { vendor: vendorLabel })}`}
                </PrimaryButton>
                <div>
                  <Link
                    to={connectorsHref}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[10px] text-muted-fg underline"
                  >
                    {t('canvas:auth.instances.manageLink')}
                  </Link>
                </div>
              </>
            ) : (
              <Link
                to={connectorsHref}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] font-medium underline"
              >
                {t('canvas:auth.instances.manageLink')}
              </Link>
            )}
          </div>
        )}

        {!instancesLoading && usable.length > 0 && multiVertex && (
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-muted-fg">
              {t('canvas:auth.nodeAssignment')}
            </span>
            <label className="text-[11px] flex items-center gap-1">
              {/* eslint-disable-next-line no-restricted-syntax -- native checkbox bound to e.target.checked; Headless UI Checkbox onChange(boolean) is incompatible with this controlled pattern */}
              <input
                type="checkbox"
                checked={split}
                onChange={(e) => setSplit(e.target.checked)}
                data-testid="connector-instance-split-toggle"
              />
              {t('canvas:auth.splitPerNode')}
            </label>
          </div>
        )}

        {!instancesLoading && usable.length > 0 && (!multiVertex || !split) && (
          <label className="block space-y-1">
            <span className="text-[11px] text-muted-fg">{t('canvas:auth.instances.connectionLabel')}</span>
            <ConnectorInstanceCombobox
              instances={usable}
              value={currentSelection}
              disabled={readOnly}
              isLoading={instancesLoading}
              disabledMatchName={
                currentSelection !== ''
                  ? availableInstances.find((i) => i.connectorInstanceId === currentSelection && !i.enabled)?.name
                  : undefined
              }
              ariaLabel={t('canvas:auth.instances.connectionLabel')}
              emptyOptionLabel={
                vertices.length > 0 && vertices.every((v) => v.optional)
                  ? noConnectionLabelFor(vendor, t, 'canvas:')
                  : undefined
              }
              onChange={(id) => onAssignAll(vendor, id)}
              {...(supportsInCanvasCreate
                ? { onCreate: () => openCreate(), onEdit: openEdit }
                : {})}
            />
          </label>
        )}

        {!instancesLoading && usable.length > 0 && multiVertex && split && (
          <div className="space-y-2">
            {vertices.map((v) => (
              <div key={v.nodeId} className="flex items-center gap-2">
                <span className="flex-1 text-xs text-fg truncate" id={`ci-label-${v.nodeId}`}>
                  {v.label}
                </span>
                <div className="w-48 flex-shrink-0">
                  <ConnectorInstanceCombobox
                    instances={usable}
                    value={v.currentInstanceId}
                    disabled={readOnly}
                    isLoading={instancesLoading}
                    disabledMatchName={
                      v.currentInstanceId !== ''
                        ? availableInstances.find((i) => i.connectorInstanceId === v.currentInstanceId && !i.enabled)?.name
                        : undefined
                    }
                    ariaLabel={v.label}
                    emptyOptionLabel={v.optional ? noConnectionLabelFor(vendor, t, 'canvas:') : undefined}
                    onChange={(id) => onAssignVertex(vendor, v.nodeId, id)}
                    {...(supportsInCanvasCreate
                      ? { onCreate: () => openCreate(v.nodeId), onEdit: openEdit }
                      : {})}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modalState.open && orgId && (
        <CredentialModal
          vendor={vendor}
          orgId={orgId}
          mode={modalState.mode}
          existingInstance={
            modalState.mode === 'edit'
              ? usable.find((i) => i.connectorInstanceId === modalState.instanceId)
              : undefined
          }
          requiredBy={vertices.map((v) => v.label).join(', ')}
          onClose={closeModal}
          onSaved={(inst) => {
            closeModal();
            // Who edits a connection does not choose it for anything.
            if (modalState.mode === 'edit') return;
            if (modalState.nodeId === undefined) onAssignAll(vendor, inst.connectorInstanceId);
            else onAssignVertex(vendor, modalState.nodeId, inst.connectorInstanceId);
          }}
        />
      )}
    </section>
  );
}
