import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CatalogConnectorDTO, ConnectorInstanceRowDTO } from '@/api/connectors';
import {
  Dialog,
  DialogTitle,
  DialogBody,
  DialogActions,
  CancelButton,
  PrimaryButton,
} from '@/components/ui';
import { CredentialModal } from '@/pages/FlowsCanvasPage/connectorInstance/CredentialModal';
import { ConnectorPickerStep } from './ConnectorPickerStep';
import { ConnectWithSlackButton } from './ConnectWithSlackButton';
import { isSignInVendor } from '@/api/connectors/useVendorOauth';
import { ConnectWithVendorButton } from './ConnectWithVendorButton';
import { ConnectWithZendeskButton } from './ConnectWithZendeskButton';
import { SignInWithGoogleButton } from './SignInWithGoogleButton';

interface ConnectorInstanceFormDialogProps {
  open: boolean;
  orgId: string;
  catalog: CatalogConnectorDTO[];
  editing?: ConnectorInstanceRowDTO | null;
  onClose: () => void;
  /**
   * Fired after CredentialModal successfully creates or updates an instance.
   * The parent typically just closes the dialog — invalidations are owned by
   * the mutation hooks inside CredentialModal.
   */
  onSaved: (instance: ConnectorInstanceRowDTO) => void;
}

/**
 * Settings → Connectors create/edit dialog. Renders identically to the
 * canvas-side credential flow by delegating the form body to CredentialModal
 * (mounted with `noDialogShell` so this component owns the dialog chrome).
 *
 *  - CREATE: a connector picker step runs first; after the user picks one and
 *    clicks Next, the dialog body swaps to CredentialModal for that vendor.
 *  - EDIT: the picker is skipped entirely — we already know the vendor from
 *    the `editing` instance, so CredentialModal mounts directly in edit mode.
 */
export function ConnectorInstanceFormDialog({
  open,
  orgId,
  catalog,
  editing,
  onClose,
  onSaved,
}: ConnectorInstanceFormDialogProps) {
  const { t } = useTranslation(['settings', 'common']);
  const isEdit = Boolean(editing);

  const [connectorId, setConnectorId] = useState('');
  // After the user picks a connector and clicks Next, we mount CredentialModal
  // for that vendor. Until then the picker step is shown.
  const [pickerComplete, setPickerComplete] = useState(false);

  // React-blessed "reset state on prop change" pattern: compare to previous
  // signature during render, reset picker state in one shot if it changed.
  // Avoids the useEffect + setState anti-pattern flagged by
  // react-hooks/set-state-in-effect.
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes
  const sig = `${editing?.connectorInstanceId ?? 'new'}::${open ? 1 : 0}`;
  const [prevSig, setPrevSig] = useState(sig);
  if (prevSig !== sig) {
    setPrevSig(sig);
    // Only reset picker state when the dialog is (re)opening. Resetting on the
    // close transition (open → false) flips the visible content back to the
    // connector picker mid close-animation after a successful save — it reads as
    // "the form jumped back to the list" (#8). On close we leave the content as
    // it was; the next open resets it.
    if (open) {
      setConnectorId('');
      setPickerComplete(false);
    }
  }

  const selectedConnector = catalog.find((c) => c.connectorId === connectorId) ?? null;

  function handleClose() {
    onClose();
  }

  // EDIT mode: skip picker entirely, mount CredentialModal directly.
  const showModalForEdit = isEdit && editing;
  // CREATE mode: show modal only once the picker has been completed.
  const showModalForCreate = !isEdit && pickerComplete && selectedConnector;

  const vendor = showModalForEdit
    ? editing.connectorVendor
    : showModalForCreate
      ? selectedConnector.vendor
      : null;

  return (
    <Dialog open={open} onClose={handleClose}>
      <DialogTitle>
        {isEdit ? t('settings:connectors.form.editTitle') : t('settings:connectors.addConnector')}
      </DialogTitle>

      <DialogBody
        data-testid="dialog-body"
        className={!isEdit && !pickerComplete ? 'max-h-[60vh] overflow-y-auto pr-1' : undefined}
      >
        {/* CREATE — picker step (shown before modal mounts). */}
        {!isEdit && !pickerComplete && (
          <ConnectorPickerStep
            catalog={catalog}
            value={connectorId}
            onChange={setConnectorId}
          />
        )}

        {/* CREATE — OAuth shortcut section. Rendered above the credential
            form when the picked vendor supports a one-click OAuth path
            (slack / google / zendesk / SIGN_IN_VENDORS, add mode only). Each button's
            postMessage handler invalidates the React Query cache; we
            close the dialog here so the parent page reflects the newly-
            created instance. If the deployment hasn't configured the
            corresponding *_CLIENT_ID/SECRET the button hides itself —
            the user can still fall through to the credential form
            below. */}
        {!isEdit && pickerComplete && selectedConnector?.vendor === 'slack' && (
          <div className="mb-4 rounded-md border border-border p-4 empty:hidden">
            <ConnectWithSlackButton
              orgId={orgId}
              onConnected={(_instanceId, _workspaceName) => {
                handleClose();
              }}
            />
          </div>
        )}

        {!isEdit && pickerComplete && selectedConnector?.vendor === 'google' && (
          <div className="mb-4 rounded-md border border-border p-4 empty:hidden">
            <SignInWithGoogleButton
              orgId={orgId}
              onConnected={(_instanceId, _accountEmail) => {
                handleClose();
              }}
            />
          </div>
        )}

        {!isEdit && pickerComplete && selectedConnector?.vendor === 'zendesk' && (
          <div className="mb-4 rounded-md border border-border p-4 empty:hidden">
            <ConnectWithZendeskButton
              orgId={orgId}
              onConnected={(_instanceId, _subdomain) => {
                handleClose();
              }}
            />
          </div>
        )}

        {!isEdit && pickerComplete && selectedConnector && isSignInVendor(selectedConnector.vendor) && (
          <div className="mb-4 rounded-md border border-border p-4 empty:hidden">
            <ConnectWithVendorButton vendor={selectedConnector.vendor} orgId={orgId} onConnected={handleClose} />
          </div>
        )}

        {/* CREATE — modal body for the picked vendor. EDIT — modal body for the
            existing instance. CredentialModal renders its own footer (test
            + save + cancel) and we hide the outer dialog footer in this case. */}
        {vendor && (
          <CredentialModal
            vendor={vendor}
            orgId={orgId}
            mode={isEdit ? 'edit' : 'create'}
            existingInstance={isEdit ? (editing ?? undefined) : undefined}
            onClose={handleClose}
            onSaved={(inst) => {
              onSaved(inst);
            }}
            noDialogShell
            hideHeader
          />
        )}
      </DialogBody>

      {/* Footer is only rendered for the picker step. Once CredentialModal
          mounts it owns its own footer (Cancel + Save + Test). */}
      {!isEdit && !pickerComplete && (
        <DialogActions data-testid="dialog-footer">
          <CancelButton onClick={handleClose}>
            {t('common:actions.cancel')}
          </CancelButton>
          <PrimaryButton
            onClick={() => setPickerComplete(true)}
            disabled={!connectorId}
          >
            {t('common:actions.next')}
          </PrimaryButton>
        </DialogActions>
      )}
    </Dialog>
  );
}
