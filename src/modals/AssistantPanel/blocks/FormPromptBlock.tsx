import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Paperclip } from 'lucide-react';
import { isAxiosError } from 'axios';
import type { TFunction } from 'i18next';
import type {
  AssistFormDescriptor,
  AssistFormSubmissionValues,
} from '../../../api/assist/types';
import { postSecretFromForm } from '../../../api/assist';
import { useAssistStream } from '../hooks/useAssistStream';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { useCredentialSchema } from '@/pages/FlowsCanvasPage/connectorInstance/hooks/useCredentialSchema';
import { isSafeHelpUrl } from '@/lib/isSafeSignedUrl';
import { SaveButton, SecondaryButton, Banner, Select, Input, UnsavedWork } from '@/components/ui';

// Mirror the connector-settings CredentialModal cap: a secret pasted from a file
// (mTLS cert/key PEM, service-account JSON) is small; anything larger is a mis-select.
const MAX_ASSIST_SECRET_FILE_BYTES = 256 * 1024; // 256 KB

interface Props {
  messageId: string;
  callId: string;
  form: AssistFormDescriptor;
  orgId: string;
  flowId: string;
  /** The answer is in the conversation already. */
  answered?: boolean;
}

/**
 * Sentinel submitted when the user picks "Create new connection" in a
 * connectorInstance picker. It round-trips to the assistant as the field value;
 * the assistant recognizes it (see the svc system prompt) and runs the
 * credential→connection flow instead of binding an existing instance.
 * MUST stay in sync with the literal documented in
 * svc/src/assist/prompts/system-prompt.template.ts.
 */
const CREATE_NEW_CONNECTION_VALUE = '__assist_create_new_connection__';

/**
 * Prefer the server's human-readable message (NestJS puts validation/conflict
 * detail in `response.data.message`) so the user sees *why* a field failed —
 * "Secret exceeds 64,000 characters" — instead of the generic axios text.
 * Falls back to a localized "couldn't save" string for network / 5xx / no-body.
 *
 * NB: we deliberately do NOT use the shared `messageFor` helper here — its
 * non-4xx branches return raw i18n keys (`errors.network`, …) that don't resolve
 * in this app's flat-keyed namespaces.
 */
function serverErrorText(err: unknown, t: TFunction): string {
  if (isAxiosError(err)) {
    const data = err.response?.data;
    if (data && typeof data === 'object') {
      const m = (data as { message?: unknown }).message;
      if (typeof m === 'string' && m.length > 0) return m;
      if (Array.isArray(m)) {
        const joined = m.filter((x): x is string => typeof x === 'string').join(', ');
        if (joined) return joined;
      }
    }
  }
  return t('panel.form.saveFailed');
}

/**
 * Renders a form requested by the assistant via the `request_user_input` tool.
 *
 * SECURITY INVARIANT: secret-kind fields NEVER traverse the LLM. On submit:
 *   1. Each secret field is POSTed directly to /assist/secrets/from-form
 *      which stores the raw value in the user's secret vault and returns a
 *      `{ variableName }` reference.
 *   2. The `variableName` reference (NOT the raw value) is what gets included
 *      in the `submitForm` payload that round-trips back to the model via SSE.
 *
 * Non-secret fields pass through as-is.
 */
export function FormPromptBlock({
  messageId,
  callId,
  form,
  orgId,
  flowId,
  answered,
}: Props) {
  const { t } = useTranslation('assist');
  const [values, setValues] = useState<Record<string, string>>({});
  // Per-secret-field filename when the value was loaded from a file (vs typed).
  // A pasted PEM loses its newlines in a single-line input, so cert/key fields are
  // read from a file instead — file.text() preserves the block exactly.
  const [fileNames, setFileNames] = useState<Record<string, string>>({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedRefs, setSavedRefs] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const { submitForm } = useAssistStream(orgId, flowId);
  const { data: connectorInstances } = useConnectorInstances(orgId);

  // Credential setup-guide link — resolved client-side from the vendor's
  // credential schema; deliberately never travels through the model context.
  const { data: credentialSchema } = useCredentialSchema(form.vendor ?? null);
  const hasSecretField = form.fields.some((f) => f.kind === 'secret');
  const guideUrl =
    hasSecretField && credentialSchema?.helpUrl && isSafeHelpUrl(credentialSchema.helpUrl)
      ? credentialSchema.helpUrl
      : null;

  const onSecretFile = async (fieldName: string, file: File) => {
    setError(null);
    if (file.size > MAX_ASSIST_SECRET_FILE_BYTES) {
      setError(t('panel.form.fileTooLarge', { max: '256 KB' }));
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setError(t('panel.form.fileReadFailed'));
      return;
    }
    setValues((v) => ({ ...v, [fieldName]: text }));
    setFileNames((n) => ({ ...n, [fieldName]: file.name }));
  };

  const clearSecretFile = (fieldName: string) => {
    setFileNames((n) => {
      const next = { ...n };
      delete next[fieldName];
      return next;
    });
    setValues((v) => ({ ...v, [fieldName]: '' }));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const payload: AssistFormSubmissionValues = {};
    const nextSaved: Record<string, string> = { ...savedRefs };
    const nextErrors: Record<string, string> = {};

    for (const f of form.fields) {
      const raw = values[f.name];
      if (f.kind === 'secret') {
        // Reuse an already-saved ref (idempotent skip on retry) — no re-POST.
        const already = nextSaved[f.name];
        if (already) {
          payload[f.name] = { variableName: already };
          continue;
        }
        if (!raw) {
          if (f.required) nextErrors[f.name] = t('panel.form.fieldRequired', { label: f.label });
          continue;
        }
        try {
          const r = await postSecretFromForm(orgId, flowId, {
            messageId,
            callId,
            fieldName: f.name,
            secretValue: raw,
            displayName: f.label,
          });
          nextSaved[f.name] = r.variableName;
          payload[f.name] = { variableName: r.variableName };
        } catch (err) {
          nextErrors[f.name] = serverErrorText(err, t);
        }
      } else {
        if (!raw && f.required) {
          nextErrors[f.name] = t('panel.form.fieldRequired', { label: f.label });
          continue;
        }
        if (raw !== undefined) payload[f.name] = raw;
      }
    }

    setSavedRefs(nextSaved);
    setFieldErrors(nextErrors);

    const errorCount = Object.keys(nextErrors).length;
    if (errorCount > 0) {
      setError(t('panel.form.someFieldsFailed', { count: errorCount }));
      setSubmitting(false);
      return;
    }

    try {
      await submitForm(callId, payload);
    } catch (err) {
      setError(serverErrorText(err, t));
    } finally {
      setSubmitting(false);
    }
  };

  if (answered) {
    return (
      <div className="my-2 rounded-lg border border-border bg-card-bg p-3 shadow-sm">
        {form.title && <div className="mb-1 text-sm font-semibold text-fg">{form.title}</div>}
        {form.description && <div className="mb-2 text-xs text-muted-fg">{form.description}</div>}
        <div className="text-xs text-muted-fg">{t('panel.answered')}</div>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="my-2 rounded-lg border border-border bg-card-bg p-3 shadow-sm"
    >
      <UnsavedWork active={Object.values(values).some(Boolean)} />
      {form.title && <div className="mb-1 text-sm font-semibold text-fg">{form.title}</div>}
      {form.description && (
        <div className="mb-2 text-xs text-muted-fg">{form.description}</div>
      )}
      {guideUrl ? (
        <a
          href={guideUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 text-xs text-muted-fg hover:text-fg hover:underline"
        >
          {t('panel.form.credentialHelpLink')}
        </a>
      ) : null}
      <div className="space-y-2.5">
        {form.fields.map((f) => (
          <div key={f.name} className="text-sm">
            <label className="block">
              <span className="font-medium text-fg">
                {f.label}
                {f.required ? <span className="ml-0.5 text-destructive">*</span> : ''}
              </span>
              {f.description && (
                <span className="mt-0.5 block text-[11px] text-muted-fg">{f.description}</span>
              )}
              {f.kind === 'select' ? (
                <Select
                  value={values[f.name] ?? ''}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.name]: e.target.value }))
                  }
                >
                  <option value="" disabled>
                    {t('panel.form.choose')}
                  </option>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              ) : f.kind === 'connectorInstance' ? (
                <Select
                  value={values[f.name] ?? ''}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.name]: e.target.value }))
                  }
                >
                  <option value="" disabled>
                    {t('panel.form.choose')}
                  </option>
                  {(connectorInstances ?? [])
                    .filter((i) => i.connectorVendor === f.vendor && i.enabled)
                    .map((i) => (
                      <option key={i.connectorInstanceId} value={i.connectorInstanceId}>
                        {i.name}
                      </option>
                    ))}
                  {/* Always offer creating a fresh connection — covers the empty-list
                      case and lets the user use different credentials per component. */}
                  <option value={CREATE_NEW_CONNECTION_VALUE}>
                    {t('panel.form.createNewConnection')}
                  </option>
                </Select>
              ) : f.kind === 'secret' && fileNames[f.name] ? (
                // Value loaded from a file — show the filename chip instead of a
                // masked single-line input (a multi-line PEM would render as one row
                // of dots and can't be verified).
                <div className="mt-0.5 flex items-center gap-2 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs text-emerald-900">
                  <Paperclip size={12} aria-hidden="true" />
                  <span className="truncate">{fileNames[f.name]}</span>
                  {!savedRefs[f.name] && (
                    <SecondaryButton
                      type="button"
                      className="ml-auto"
                      onClick={() => clearSecretFile(f.name)}
                    >
                      {t('panel.form.replaceFile')}
                    </SecondaryButton>
                  )}
                </div>
              ) : (
                <Input
                  type={f.kind === 'secret' ? 'password' : 'text'}
                  autoComplete={f.kind === 'secret' ? 'off' : 'on'}
                  // svc keeps the first value that a field of this form got (web-025-05).
                  disabled={Boolean(savedRefs[f.name])}
                  value={values[f.name] ?? ''}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [f.name]: e.target.value }))
                  }
                />
              )}
            </label>
            {/* Secret fields accept a file (PEM cert/key, JSON key) so newline-bearing
                values survive intact — pasting them into a single-line input strips
                the line breaks. Rendered outside the <label> so it doesn't shadow the
                field's input for label-association. */}
            {f.kind === 'secret' && !fileNames[f.name] && !savedRefs[f.name] && (
              <div className="mt-1">
                <SecondaryButton
                  type="button"
                  className="inline-flex items-center gap-1"
                  onClick={() => fileInputRefs.current[f.name]?.click()}
                >
                  <Paperclip size={11} aria-hidden="true" />
                  {t('panel.form.uploadFile')}
                </SecondaryButton>
                {/* eslint-disable-next-line no-restricted-syntax -- hidden file input triggered by the button above; no intent file-upload component exists */}
                <input
                  ref={(el) => {
                    fileInputRefs.current[f.name] = el;
                  }}
                  type="file"
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void onSecretFile(f.name, file);
                  }}
                />
              </div>
            )}
            {fieldErrors[f.name] ? (
              <span className="mt-0.5 block text-[11px] text-destructive">
                {fieldErrors[f.name]}
              </span>
            ) : savedRefs[f.name] ? (
              <span className="mt-0.5 block text-[11px] text-green-600 dark:text-green-400">
                {t('panel.form.saved')}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      {error && (
        <Banner intent="danger" role="alert" className="mt-2">
          {error}
        </Banner>
      )}
      <SaveButton
        type="submit"
        disabled={submitting}
        className="mt-3"
      >
        {submitting ? t('panel.form.submitting') : (form.submitLabel ?? t('panel.form.submit'))}
      </SaveButton>
    </form>
  );
}
