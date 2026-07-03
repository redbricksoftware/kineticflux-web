import { useTranslation } from 'react-i18next';
import { useErrorModalStore } from '@/stores/errorModalStore';
import { useAuthStore } from '@/auth/authStore';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { ValidationError } from '@kineticflux/shared-dto/validators/types';
import { formatValidationError } from '@/pages/FlowsCanvasPage/saveErrors';
import type { ErrorConsoleEntry } from '@/stores/errorConsoleStore';
import { useErrorConsoleDockStore } from './errorConsoleDockStore';
import {
  Dialog,
  DialogTitle,
  DialogBody,
  DialogActions,
  SecondaryButton,
  PrimaryButton,
} from '@/components/ui';

/**
 * After errorConsoleStore.push() projects an AxiosError, validation errors
 * live at entry.error.data.errors (the projected shape), NOT at
 * entry.error.response.data.errors (the original AxiosError shape which is
 * dropped to prevent .config header leaks — SEV-H fix).
 *
 * Plain-object errors passed directly by callers also land here unchanged,
 * so we check both shapes: projected ({data:{errors}}) takes priority.
 */
interface ProjectedAxiosPayload {
  /** Present after projectError() flattens an AxiosError. */
  data?: { errors?: ValidationError[] };
  /** Present on un-projected plain-object errors (legacy callers). */
  response?: { data?: { errors?: ValidationError[] } };
}

function extractValidationErrors(entry: ErrorConsoleEntry): ValidationError[] {
  const payload = entry.error as ProjectedAxiosPayload | undefined;
  // Projected shape first (post-SEV-H AxiosError projection)
  const projectedErrors = payload?.data?.errors;
  if (Array.isArray(projectedErrors)) return projectedErrors;
  // Fallback: plain-object errors with the original response.data.errors shape
  const legacyErrors = payload?.response?.data?.errors;
  return Array.isArray(legacyErrors) ? legacyErrors : [];
}

export function ErrorDetailsModal() {
  const { t } = useTranslation('errors');
  const { t: tCanvas } = useTranslation('canvas');
  const entry = useErrorModalStore((s) => s.entry);
  const close = useErrorModalStore((s) => s.close);
  const openConsole = useErrorConsoleDockStore((s) => s.openWithEntryId);
  const isPlatformAdmin = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.PLATFORM_ADMIN),
  );

  const validationErrors = entry ? extractValidationErrors(entry) : [];

  return (
    <Dialog
      open={!!entry}
      onClose={close}
      aria-label={t('modal.title')}
    >
      <DialogTitle>{t('modal.title')}</DialogTitle>
      <DialogBody>
        {entry && (
          <>
            <p className="mt-2 text-sm text-red-700">{entry.summary}</p>
            {validationErrors.length > 0 ? (
              <ul className="mt-3 space-y-1 text-xs text-zinc-950 dark:text-white">
                {validationErrors.map((e, i) => (
                  <li key={`${e.code}-${'nodeId' in e ? e.nodeId : i}`} className="rounded bg-red-50 px-2 py-1 font-mono dark:bg-red-950/30">
                    {formatValidationError(e, tCanvas)}
                  </li>
                ))}
              </ul>
            ) : isPlatformAdmin ? (
              // web-11-F3: raw error detail (message / stringified error) is only
              // shown to PLATFORM_ADMINs. Non-admins see the already-sanitized
              // summary above, which avoids exposing internal stack/id detail.
              <pre className="mt-3 max-h-60 overflow-auto rounded bg-zinc-50 p-2 text-xs dark:bg-zinc-800">
                {entry.error instanceof Error
                  ? entry.error.message
                  : JSON.stringify(entry.error, null, 2)}
              </pre>
            ) : null}
          </>
        )}
      </DialogBody>
      <DialogActions>
        {isPlatformAdmin && entry && (
          <SecondaryButton
            type="button"
            onClick={() => {
              openConsole(entry.id);
              close();
            }}
          >
            {t('modal.openInConsole')}
          </SecondaryButton>
        )}
        <PrimaryButton type="button" onClick={close}>
          {t('modal.close')}
        </PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}
