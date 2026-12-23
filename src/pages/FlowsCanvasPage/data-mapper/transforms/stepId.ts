import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';

/**
 * Returns a per-item key for a transform step list that is unique within the
 * current step array.
 *
 * NOTE (web-23-F6): `originalIdx` is the step's *current position* in the
 * array, NOT a stable identity — it changes when items are reordered or
 * removed, causing React to remount those rows rather than reuse them.  This
 * is acceptable only because all step rows are fully prop-driven (no
 * uncontrolled internal state), so remounting on reorder is harmless.
 *
 * If a step row ever gains uncontrolled state, replace this with an explicit
 * UUID `_id` field on the DTO (requires a shared-dto bump — tracked as a
 * low-priority follow-up).
 */
export function stepId(step: TransformStepDTO, originalIdx: number): string {
  if (step.kind === 'builtin') {
    return `builtin-${step.op}-${originalIdx}`;
  }
  // Not by the source: it changes with each letter typed, and a new key takes the focus.
  return `js-${originalIdx}`;
}
