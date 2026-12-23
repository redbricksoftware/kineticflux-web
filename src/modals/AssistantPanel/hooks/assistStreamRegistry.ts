/**
 * Module-level registry for the Assist SSE AbortController, keyed by the
 * (orgId, flowId) pair the stream belongs to.
 *
 * WHY THIS IS NOT A `useRef`: `useAssistStream` is instantiated INDEPENDENTLY
 * by Composer, FormPromptBlock and ConfirmationBlock, all against the same
 * flow. A per-React-instance controller meant a stream started by a form
 * submission was invisible to the Composer — its Stop button aborted its own
 * (null) ref while nulling `streaming`, so the real stream kept running and
 * billing with the composer unlocked, and the next send opened a SECOND
 * concurrent stream that the abort-previous-on-send defense could not reach.
 * Both defenses only work if every instance operates on THE in-flight stream,
 * which means the controller has to live outside React.
 *
 * The mount refcount exists for the same reason. The deferred abort-on-unmount
 * (WEB-PERF-003 / BUG-QA-1) must fire when the PANEL closes — i.e. when the
 * last consumer for a key goes away — not when any single block unmounts. It
 * also still absorbs React StrictMode's synchronous mount → cleanup → mount:
 * the count dips to 0 and is back to 1 before the macrotask runs.
 *
 * Keys are per (orgId, flowId) so a stream for one flow is never aborted by
 * another flow's panel.
 */

interface StreamEntry {
  controller: AbortController | null;
  /** Number of currently-mounted `useAssistStream` consumers for this key. */
  mounted: number;
}

const entries = new Map<string, StreamEntry>();

export function assistStreamKey(orgId: string, flowId: string): string {
  return `${orgId}::${flowId}`;
}

function entryFor(key: string): StreamEntry {
  let entry = entries.get(key);
  if (!entry) {
    entry = { controller: null, mounted: 0 };
    entries.set(key, entry);
  }
  return entry;
}

/** Drops fully-idle entries so a long session doesn't accumulate dead keys. */
function pruneIfIdle(key: string): void {
  const entry = entries.get(key);
  if (entry && entry.controller === null && entry.mounted === 0) entries.delete(key);
}

export function getStreamController(key: string): AbortController | null {
  return entries.get(key)?.controller ?? null;
}

export function setStreamController(key: string, controller: AbortController): void {
  entryFor(key).controller = controller;
}

/**
 * Releases the controller ONLY if it is still the current one — a newer
 * `consume()` that already claimed the key must not have its controller
 * cleared by its predecessor's teardown.
 */
export function clearStreamController(key: string, controller: AbortController): void {
  const entry = entries.get(key);
  if (!entry || entry.controller !== controller) return;
  entry.controller = null;
  pruneIfIdle(key);
}

export function retainStreamMount(key: string): void {
  entryFor(key).mounted += 1;
}

export function releaseStreamMount(key: string): void {
  const entry = entries.get(key);
  if (!entry) return;
  entry.mounted = Math.max(0, entry.mounted - 1);
  pruneIfIdle(key);
}

export function hasStreamMounts(key: string): boolean {
  return (entries.get(key)?.mounted ?? 0) > 0;
}

/** Turns that were interrupted and that svc may still be saving. */
const beingSaved = new Map<string, Promise<unknown>>();

/** What a person saves meanwhile waits for svc, but not for long. */
const SAVE_WAITS_MS = 6000;

export function setTurnBeingSaved(key: string, saved: Promise<unknown>): void {
  beingSaved.set(key, saved);
  void saved.finally(() => {
    if (beingSaved.get(key) === saved) beingSaved.delete(key);
  });
}

/** Resolves when svc has saved what an interrupted turn did to the flow; undefined if there is none. */
export function turnBeingSaved(key: string): Promise<unknown> | undefined {
  const saved = beingSaved.get(key);
  return saved && Promise.race([saved, new Promise((resolve) => setTimeout(resolve, SAVE_WAITS_MS))]);
}

/** Test-only: drops all registry state between specs. */
export function resetAssistStreamRegistry(): void {
  entries.clear();
  beingSaved.clear();
}
