import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AssistFormDescriptor,
  AssistFormSubmissionValues,
} from '../../../api/assist/types';
import { postSecretFromForm } from '../../../api/assist';
import { useAssistStream } from '../hooks/useAssistStream';
import { useConnectorInstances } from '@/api/connectors/useConnectorInstances';
import { SaveButton, Banner, Select, Input } from '@/components/ui';

interface Props {
  messageId: string;
  callId: string;
  form: AssistFormDescriptor;
  orgId: string;
  flowId: string;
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
  const { data: connectorInstances } = useConnectorInstances(orgId);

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
            if (f.required) throw new Error(t('panel.form.fieldRequired', { label: f.label }));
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
          if (!raw && f.required) throw new Error(t('panel.form.fieldRequired', { label: f.label }));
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
      className="my-2 rounded-lg border border-border bg-card-bg p-3 shadow-sm"
    >
      {form.title && <div className="mb-1 text-sm font-semibold text-fg">{form.title}</div>}
      {form.description && (
        <div className="mb-2 text-xs text-muted-fg">{form.description}</div>
      )}
      <div className="space-y-2.5">
        {form.fields.map((f) => (
          <label key={f.name} className="block text-sm">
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
            ) : (
              <Input
                type={f.kind === 'secret' ? 'password' : 'text'}
                autoComplete={f.kind === 'secret' ? 'off' : 'on'}
                value={values[f.name] ?? ''}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [f.name]: e.target.value }))
                }
              />
            )}
          </label>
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
