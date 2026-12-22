import { useTranslation } from 'react-i18next';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { useAlertStore } from '@/stores/alertStore';
import { PrimaryButton, CancelButton } from '@/components/ui';

/**
 * SECURITY INVARIANT (web-17-F4): component-assist patches MUST NOT contain
 * resolved secret values. The server uses secret-ref placeholders (e.g.
 * "__secretref_...") rather than inline secrets. This client-side redactor is a
 * defence-in-depth backstop: it scrubs any patch field whose key matches
 * common secret-typed names, or that the component declares as a secret, before rendering the patch JSON in the <pre> block.
 *
 * Key-based only (mirrors the logger/errorConsole redaction contract): class
 * instances and message strings are NOT scrubbed. Nested objects ARE walked one
 * level — the typical patch shape is a flat Record<string, unknown>.
 *
 * --- SECURITY REVIEWER NOTE ---
 * Flag for mandatory review: this redactor is the only client-side guard against
 * a future server regression that inadvertently includes a resolved credential in
 * a proposal patch. The server-side invariant (never include resolved secrets in
 * patches) must hold independently; this is a belt-and-suspenders client guard.
 */
const SECRET_KEY_PATTERN = /(?:^|_)(token|secret|password|key|authorization|apikey|api_key|credential|bearer)(?:_|$)/i;

type IsSecret = (name: string) => boolean | undefined;

function redactPatch(patch: Record<string, unknown>, isSecret?: IsSecret): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (isSecret?.(k) ?? SECRET_KEY_PATTERN.test(k)) {
      result[k] = '[redacted]';
    } else if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      // Walk one level of nesting (typical patch shape is flat but guard anyway)
      result[k] = redactPatch(v as Record<string, unknown>);
    } else {
      result[k] = v;
    }
  }
  return result;
}

/** What svc sends in place of a value that must not reach the browser. */
const HIDDEN_BY_SVC = '[REDACTED]';

function hasHiddenValue(value: unknown): boolean {
  if (value !== null && typeof value === 'object') return Object.values(value).some(hasHiddenValue);
  return value === HIDDEN_BY_SVC;
}

interface Props {
  vertexId: string;
  proposal: { callId: string; patch: Record<string, unknown>; rationale: string };
  onApplyPatch: (vertexId: string, applied: Record<string, unknown>) => void;
  /** What the component declares about an input. Undefined when that is not known: then the name decides. */
  isSecretInput?: IsSecret;
}

/**
 * Renders the Assist proposal returned by the popover stream and offers
 * Apply / Dismiss actions.
 *
 * "Apply" partitions `proposal.patch` into `applied` (free fields) vs
 * `skipped` (fields the user touched between request-time and apply-time, as
 * tracked in `userEditedFields` on the store). The applied subset is handed
 * back to the canvas via `onApplyPatch` (the canvas owns the xyflow node
 * mutation + dirty-flag wiring; we never reach into a global flow store from
 * here). The skipped set is surfaced as an info alert so the user knows we
 * didn't clobber their edits. A field that svc sent hidden is not applied
 * either: the step would get the placeholder in place of its value.
 */
export function ProposalBlock({ vertexId, proposal, onApplyPatch, isSecretInput }: Props) {
  const { t } = useTranslation('assist');
  const userEditedFields = useComponentAssistStore((s) => s.userEditedFields);
  const close = useComponentAssistStore((s) => s.close);
  const pushAlert = useAlertStore((s) => s.push);

  const onApply = () => {
    const skipped: string[] = [];
    const hidden: string[] = [];
    const applied: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(proposal.patch)) {
      if (userEditedFields.has(k)) {
        skipped.push(k);
      } else if (hasHiddenValue(v)) {
        hidden.push(k);
      } else {
        applied[k] = v;
      }
    }
    if (Object.keys(applied).length > 0) {
      onApplyPatch(vertexId, applied);
      if (skipped.length === 0 && hidden.length === 0) {
        const n = Object.keys(applied).length;
        pushAlert({
          variant: 'info',
          title: t('popover.appliedFields', { count: n }),
        });
      }
    }
    if (skipped.length) {
      pushAlert({
        variant: 'info',
        title: t('popover.skippedFields', { count: skipped.length }),
        description: t('popover.skippedDescription', { fields: skipped.join(', ') }),
      });
    }
    if (hidden.length) {
      pushAlert({
        variant: 'warning',
        title: t('popover.hiddenFields', { count: hidden.length }),
        description: t('popover.hiddenDescription', { fields: hidden.join(', ') }),
        ttl: null,
      });
    }
    close();
  };

  return (
    <div className="space-y-2 border-t border-border p-2">
      <div className="text-xs text-muted-fg">{proposal.rationale}</div>
      {/* web-17-F4: render the redacted patch (secret-typed keys → '[redacted]').
           React escapes the string — no dangerouslySetInnerHTML. */}
      <pre className="rounded bg-bg p-2 text-[10px] text-fg">
        {JSON.stringify(redactPatch(proposal.patch, isSecretInput), null, 2)}
      </pre>
      <div className="flex gap-2">
        <PrimaryButton
          type="button"
          onClick={onApply}
        >
          {t('popover.apply')}
        </PrimaryButton>
        <CancelButton
          type="button"
          onClick={close}
        >
          {t('popover.dismiss')}
        </CancelButton>
      </div>
    </div>
  );
}
