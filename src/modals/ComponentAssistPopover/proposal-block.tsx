import { useComponentAssistStore } from '@/stores/componentAssistStore';

interface Props {
  vertexId: string;
  proposal: { callId: string; patch: Record<string, unknown>; rationale: string };
}

/**
 * Renders the Assist proposal returned by the popover stream and offers
 * Apply / Dismiss actions.
 *
 * "Apply" partitions `proposal.patch` into `applied` (free fields) vs
 * `skipped` (fields the user touched between request-time and apply-time, as
 * tracked in `userEditedFields` on the store). The skipped set is surfaced
 * via `console.info` for now; a future task will replace this with a toast or
 * inline notice once we have a notification primitive on the canvas page.
 *
 * NOTE — `applyConfigPatchToVertex` is intentionally NOT wired here. The
 * canvas-state mutation API (likely `setNodes` on the xyflow instance, or a
 * dedicated `flowEditorStore`) is owned by the canvas renderer and the
 * integration is being deferred to a follow-up task. Until then "Apply" only
 * computes the partition and closes the popover so the user-facing flow is
 * complete and the data shape is ready for the eventual wire-up.
 */
export function ProposalBlock({ vertexId, proposal }: Props) {
  void vertexId;
  const userEditedFields = useComponentAssistStore((s) => s.userEditedFields);
  const close = useComponentAssistStore((s) => s.close);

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
    // TODO: wire to the canvas store's vertex-config mutation API
    // (e.g. setNodes on the xyflow instance, or a `flowEditorStore`
    // helper). For now we only compute the partition + close — the actual
    // patch application is deferred to a follow-up task.
    void applied;
    if (skipped.length) {
      // eslint-disable-next-line no-console
      console.info(
        `${skipped.length} field${skipped.length > 1 ? 's' : ''} skipped — you edited it during the proposal.`,
      );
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
          Apply
        </button>
        <button
          type="button"
          onClick={close}
          className="rounded border px-2 py-1 text-sm"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
