import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AssistFormDescriptor,
  AssistFormSubmissionValues,
} from '../../../api/assist/types';
import { postSecretFromForm } from '../../../api/assist';
import { useAssistStream } from '../hooks/useAssistStream';

interface Props {
  messageId: string;
  callId: string;
  form: AssistFormDescriptor;
  orgId: string;
  flowId: string;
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
}: Props) {
  const { t } = useTranslation('assist');
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { submitForm } = useAssistStream(orgId, flowId);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload: AssistFormSubmissionValues = {};
      for (const f of form.fields) {
        const raw = values[f.name];
        if (f.kind === 'secret') {
          if (!raw) {
            if (f.required) throw new Error(`${f.label} is required`);
            continue;
          }
          const r = await postSecretFromForm(orgId, flowId, {
            messageId,
            callId,
            fieldName: f.name,
            secretValue: raw,
            displayName: f.label,
          });
          payload[f.name] = { variableName: r.variableName };
        } else {
          if (!raw && f.required) throw new Error(`${f.label} is required`);
          if (raw !== undefined) payload[f.name] = raw;
        }
      }
      await submitForm(callId, payload);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      className="border rounded p-3 my-2 bg-gray-50"
    >
      {form.title && <div className="font-semibold mb-1">{form.title}</div>}
      {form.description && (
        <div className="text-xs text-gray-600 mb-2">{form.description}</div>
      )}
      <div className="space-y-2">
        {form.fields.map((f) => (
          <label key={f.name} className="block text-sm">
            <span className="font-medium">
              {f.label}
              {f.required ? ' *' : ''}
            </span>
            {f.description && (
              <span className="block text-[11px] text-gray-500">
                {f.description}
              </span>
            )}
            {f.kind === 'select' ? (
              <select
                value={values[f.name] ?? ''}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [f.name]: e.target.value }))
                }
                className="mt-1 w-full border rounded px-2 py-1"
              >
                <option value="" disabled>
                  {t('panel.form.choose')}
                </option>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={f.kind === 'secret' ? 'password' : 'text'}
                autoComplete={f.kind === 'secret' ? 'off' : 'on'}
                value={values[f.name] ?? ''}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [f.name]: e.target.value }))
                }
                className="mt-1 w-full border rounded px-2 py-1"
              />
            )}
          </label>
        ))}
      </div>
      {error && <div className="text-xs text-red-700 mt-2">{error}</div>}
      <button
        type="submit"
        disabled={submitting}
        className="mt-3 px-3 py-1 border rounded bg-white"
      >
        {submitting ? t('panel.form.submitting') : (form.submitLabel ?? t('panel.form.submit'))}
      </button>
    </form>
  );
}
