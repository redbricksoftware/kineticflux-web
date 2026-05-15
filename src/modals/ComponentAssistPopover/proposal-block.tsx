import { useTranslation } from 'react-i18next';
import { useComponentAssistStore } from '@/stores/componentAssistStore';
import { useAlertStore } from '@/stores/alertStore';

interface Props {
  vertexId: string;
  proposal: { callId: string; patch: Record<string, unknown>; rationale: string };
  onApplyPatch: (vertexId: string, applied: Record<string, unknown>) => void;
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
 * didn't clobber their edits.
 */
export function ProposalBlock({ vertexId, proposal, onApplyPatch }: Props) {
  const { t } = useTranslation('assist');
  const userEditedFields = useComponentAssistStore((s) => s.userEditedFields);
  const close = useComponentAssistStore((s) => s.close);
  const pushAlert = useAlertStore((s) => s.push);

  const onApply = () => {
    const skipped: string[] = [];
    const applied: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(proposal.patch)) {
      if (userEditedFields.has(k)) {
        skipped.push(k);
      } else {
        applied[k] = v;
      }
    }
    if (Object.keys(applied).length > 0) {
      onApplyPatch(vertexId, applied);
      if (skipped.length === 0) {
        const n = Object.keys(applied).length;
        pushAlert({
          variant: 'info',
          title: `Applied ${n} field${n > 1 ? 's' : ''}`,
        });
      }
    }
    if (skipped.length) {
      pushAlert({
        variant: 'info',
        title: `${skipped.length} field${skipped.length > 1 ? 's' : ''} skipped`,
        description: `You edited ${skipped.join(', ')} during the proposal — kept your value.`,
      });
    }
    close();
  };

  return (
    <div className="space-y-2 border-t p-2">
      <div className="text-xs text-gray-500">{proposal.rationale}</div>
      <pre className="rounded bg-gray-50 p-2 text-[10px]">
        {JSON.stringify(proposal.patch, null, 2)}
      </pre>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onApply}
          className="rounded border px-2 py-1 text-sm"
        >
          {t('popover.apply')}
        </button>
        <button
          type="button"
          onClick={close}
          className="rounded border px-2 py-1 text-sm"
        >
          {t('popover.dismiss')}
        </button>
      </div>
    </div>
  );
}
