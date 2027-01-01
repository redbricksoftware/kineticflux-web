import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { useCatalog } from '@/api/connectors/useCatalog';
import { ConnectorInstanceCombobox } from '../../connectorInstance/ConnectorInstanceCombobox';
import { CredentialModal } from '../../connectorInstance/CredentialModal';
import { noConnectionLabelFor } from '../../connectorInstance/noConnectionLabel';
import { supportsInCanvasCreate } from '../../connectorInstance/supportsInCanvasCreate';

interface StepConnectorInstanceFieldProps {
  orgId: string;
  nodeId: string;
  vendor: string;
  stepLabel: string;
  label: string;
  value: string;
  optional?: boolean;
  readOnly?: boolean;
  focusToken?: number;
  onAssignVertex: (vendor: string, nodeId: string, connectorInstanceId: string) => void;
}

type ModalState =
  | { open: false }
  | { open: true; mode: 'create' }
  | { open: true; mode: 'edit'; instanceId: string };

/**
 * Editable connection picker inside the step settings panel. Uses the same
 * combobox, credential modal, and per-step assignment callback as the
 * Authentication panel so undo and dirty tracking behave identically.
 */
export function StepConnectorInstanceField({
  orgId,
  nodeId,
  vendor,
  stepLabel,
  label,
  value,
  optional = false,
  readOnly = false,
  focusToken,
  onAssignVertex,
}: StepConnectorInstanceFieldProps) {
  const { t } = useTranslation('canvas');
  const { data: instances, isLoading } = useConnectorInstances(orgId);
  const { data: catalog } = useCatalog();
  const [modalState, setModalState] = useState<ModalState>({ open: false });

  const vendorInstances = (instances ?? []).filter((i) => i.connectorVendor === vendor);
  const usable = vendorInstances.filter((i) => i.enabled);
  const loading = Boolean(isLoading) || instances === undefined;
  const disabledMatch = value !== ''
    ? vendorInstances.find((i) => i.connectorInstanceId === value && !i.enabled)
    : undefined;
  const catalogEntry = (catalog ?? []).find((c) => c.vendor === vendor);
  const canCreateInCanvas = supportsInCanvasCreate(vendor, catalogEntry?.supportsInCanvasCreate);
  const connectorsHref = orgId ? `/organizations/${orgId}/settings/connectors` : '/settings/connectors';

  const closeModal = () => setModalState({ open: false });

  return (
    <div className="space-y-1">
      <ConnectorInstanceCombobox
        instances={usable}
        value={value}
        disabled={readOnly}
        isLoading={loading}
        disabledMatchName={disabledMatch?.name}
        ariaLabel={label}
        emptyOptionLabel={optional ? noConnectionLabelFor(vendor, t) : undefined}
        focusToken={focusToken}
        onChange={(id) => onAssignVertex(vendor, nodeId, id)}
        {...(canCreateInCanvas
          ? {
              onCreate: () => setModalState({ open: true, mode: 'create' }),
              onEdit: (instanceId) => setModalState({ open: true, mode: 'edit', instanceId }),
            }
          : {})}
      />
      {!loading && usable.length === 0 && !canCreateInCanvas && (
        <Link
          to={connectorsHref}
          target="_blank"
          rel="noreferrer"
          className="inline-block text-[11px] font-medium text-muted-fg underline hover:text-fg"
        >
          {t('auth.instances.manageLink')}
        </Link>
      )}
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
          requiredBy={stepLabel}
          onClose={closeModal}
          onSaved={(inst) => {
            closeModal();
            if (modalState.mode === 'edit') return;
            onAssignVertex(vendor, nodeId, inst.connectorInstanceId);
          }}
        />
      )}
    </div>
  );
}
