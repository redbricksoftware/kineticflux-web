import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';
import { useFlowInterface } from '@/api/flows/useFlowInterface';
import { useFlowTypedInputs } from './useFlowTypedInputs';

/**
 * Typed-input fields for a mode:'prod' run (RunButton + the pill's "Run
 * published version" overflow action — both always execute against
 * flow.publishedVersionId). Prefers svc's normalized, stamped flowInterface
 * (GET .../flows/:flowId/interface, which resolves publishedVersionId first —
 * see svc flow.service.ts getVersionInterface) over the live canvas node's
 * raw `__inputs`, so a legacy alias-cased field type (FLOWIO-TYPES) renders
 * with its real control (checkbox/select/textarea) instead of falling
 * through to a plain text input. Falls back to the canvas-derived fields
 * while the fetch is in flight, on a genuine fetch failure, or when the flow
 * has no typed interface at all (422 FLOW_NOT_CALLABLE) — this only
 * upgrades the data source opportunistically, it never blocks or delays the
 * Run action.
 *
 * NOT used by TestRunButton: mode:'test' always executes flow.draftVersionId,
 * but this endpoint prefers the PUBLISHED version when one exists — using it
 * there would show stale published-version fields while an unpublished draft
 * edit is in flight, which would be a regression, not a fix.
 */
export function usePublishedRunInputFields(
  orgId: string,
  flowId: string,
): { inputFields: FlowIoFieldDTO[]; hasTypedInputs: boolean } {
  const canvas = useFlowTypedInputs();
  const { data } = useFlowInterface(orgId, flowId);
  const inputFields = data?.inputs ?? canvas.inputFields;
  const hasTypedInputs = data ? data.inputs.length > 0 : canvas.hasTypedInputs;
  return { inputFields, hasTypedInputs };
}
