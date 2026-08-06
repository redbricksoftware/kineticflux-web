/**
 * Declares WHY the flow canvas's resolved version id is about to change.
 *
 * The canvas reseeds nodes/edges whenever that id changes. That is correct for
 * an explicit reload — Revert, "discard mine and load theirs" — and destructive
 * for anything else while the user has unsaved edits: a lock toggle refetching
 * after another editor saved would replace the whole in-memory graph with no
 * prompt and no undo. Version identity alone cannot tell the two apart (see
 * meta/todo_and_plans/2026-08-03-canvas-reseed-unsaved-work-loss.md), so the
 * initiator of an intentional reload declares it here BEFORE invalidating the
 * flow query and the canvas consumes the declaration when the version arrives.
 *
 * An intent names the exact version it targets, so it can only ever authorize
 * replacing the canvas with that one version — a revert that never lands cannot
 * leave a token behind that later blesses some other editor's save. The TTL is
 * the second half of that guarantee, for the version id that does eventually
 * show up from an unrelated cause.
 *
 * Module-level rather than context or props because the initiators (useRevertFlow,
 * in src/api) and the consumer (the canvas page) sit on opposite sides of the
 * page→shared dependency direction WEB-ARCH-001 enforces — src/api may not import
 * from src/pages, so the declaration has to meet in a shared module.
 */

export type ReseedIntentReason = 'revert' | 'discardMine';

interface ReseedIntent {
  versionId: string;
  reason: ReseedIntentReason;
  markedAt: number;
}

/**
 * A declared reload is consumed one refetch round-trip after it is marked.
 * Anything older is a reload that never arrived (failed mutation, abandoned
 * page) and must not authorize a clobber if its version id surfaces later.
 */
const INTENT_TTL_MS = 60_000;

const intents = new Map<string, ReseedIntent>();

/** Declare that a reload to `versionId` is expected and should replace the canvas. */
export function markReseedIntent(flowId: string, versionId: string, reason: ReseedIntentReason): void {
  intents.set(flowId, { versionId, reason, markedAt: Date.now() });
}

/**
 * Returns the reason iff an unexpired intent for exactly this version was
 * declared, clearing it. A non-matching intent is left in place — the reload it
 * describes may still be in flight behind an unrelated refetch.
 */
export function consumeReseedIntent(flowId: string, versionId: string | null): ReseedIntentReason | null {
  const intent = intents.get(flowId);
  if (!intent) return null;
  if (Date.now() - intent.markedAt > INTENT_TTL_MS) {
    intents.delete(flowId);
    return null;
  }
  if (versionId === null || intent.versionId !== versionId) return null;
  intents.delete(flowId);
  return intent.reason;
}

/** Withdraw a declaration whose reload failed, so it cannot be consumed later. */
export function clearReseedIntent(flowId: string): void {
  intents.delete(flowId);
}

/** Test-only: drop every declaration so intents cannot bleed between tests. */
export function resetReseedIntents(): void {
  intents.clear();
}
