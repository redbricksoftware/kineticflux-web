import type { TransformStepDTO } from '@kineticflux/shared-dto/components/data-mapper/transform-step.dto';

/**
 * Returns a stable per-item key for a transform step list.
 *
 * W10: lists of reorderable transform steps must NOT use `key={idx}` because
 * React reuses the DOM element at the same position when items are reordered,
 * leading to stale controlled-input state. Instead we derive a key from the
 * step's identity + its position in the full chain.
 *
 * The position (originalIdx) is stable across edits to other steps and is
 * specific enough for the Phase-1 single-user scenario. A future enhancement
 * could introduce an explicit UUID `_id` field on each step DTO, but that
 * requires a shared-dto bump — tracked as a low-priority follow-up.
 */
export function stepId(step: TransformStepDTO, originalIdx: number): string {
  if (step.kind === 'builtin') {
    return `builtin-${step.op}-${originalIdx}`;
  }
  // JS steps: use the first 12 chars of source as a fingerprint + position so
  // that two identical JS bodies at different positions still differ.
  const fingerprint = step.source.slice(0, 12).replace(/\s+/g, '_');
  return `js-${fingerprint}-${originalIdx}`;
}
