import { useTranslation } from 'react-i18next';
import { useErrorModalStore } from '@/stores/errorModalStore';
import { useAuthStore } from '@/auth/authStore';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import type { ValidationError } from '@kineticflux/shared-dto/dist/validators/types';
import { formatValidationError } from '@/pages/FlowsCanvasPage/saveErrors';
import type { ErrorConsoleEntry } from '@/stores/errorConsoleStore';
import { useErrorConsoleDockStore } from './errorConsoleDockStore';

interface AxiosLikeErrorPayload {
  response?: { data?: { errors?: ValidationError[] } };
}

function extractValidationErrors(entry: ErrorConsoleEntry): ValidationError[] {
  const payload = entry.error as AxiosLikeErrorPayload | undefined;
  const errors = payload?.response?.data?.errors;
  return Array.isArray(errors) ? errors : [];
}

export function ErrorDetailsModal() {
  const { t } = useTranslation('errors');
  const entry = useErrorModalStore((s) => s.entry);
  const close = useErrorModalStore((s) => s.close);
  const openConsole = useErrorConsoleDockStore((s) => s.openWithEntryId);
  const isPlatformAdmin = useAuthStore((s) =>
    s.hasPermission(null, PermissionENUM.PLATFORM_ADMIN),
  );

  if (!entry) return null;

  const validationErrors = extractValidationErrors(entry);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('modal.title')}
      onClick={close}
    >
      <div
        className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-lg border border-border bg-bg p-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-semibold">{t('modal.title')}</h2>
        <p className="mt-2 text-sm text-red-700">{entry.summary}</p>
        {validationErrors.length > 0 ? (
          <ul className="mt-3 space-y-1 text-xs text-foreground">
            {validationErrors.map((e, i) => (
              <li key={i} className="rounded bg-red-50 px-2 py-1 font-mono">
                {formatValidationError(e)}
              </li>
            ))}
          </ul>
        ) : (
          <pre className="mt-3 max-h-60 overflow-auto rounded bg-bg-muted p-2 text-xs">
            {entry.error instanceof Error ? entry.error.message : String(entry.error)}
          </pre>
        )}
        <div className="mt-4 flex items-center justify-end gap-2">
          {isPlatformAdmin && (
            <button
              type="button"
              className="rounded border border-border px-3 py-1.5 text-xs"
              onClick={() => {
                openConsole(entry.id);
                close();
              }}
            >
              {t('modal.openInConsole')}
            </button>
          )}
          <button
            type="button"
            className="rounded bg-foreground px-3 py-1.5 text-xs text-bg"
            onClick={close}
          >
            {t('modal.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
