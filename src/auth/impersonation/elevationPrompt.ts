export interface ElevationPromptRequest {
  actionDescription: string;
  resolve: (reason: string | null) => void;
}

type Listener = (req: ElevationPromptRequest | null) => void;

let pending: ElevationPromptRequest | null = null;
let listener: Listener | null = null;

// The in-flight prompt promise. Concurrent callers that arrive while a single
// modal is open all await this same promise and receive the same resolved
// reason — we never open a second modal or null-out an earlier caller. Once it
// settles it is cleared so the next distinct call opens a fresh prompt.
//
// AUDIT-FIDELITY (WEB-SEC-004, fixed): this coalescing is now the ONLY way a
// reason is ever shared across requests. api/client.ts calls
// promptElevationReason() unconditionally on every mutating write during
// impersonation — there is no cross-request cache it can read to skip
// prompting, so a resolved reason can never be silently reused for a write
// that arrives after the modal has already closed. Two writes only ever
// share a reason when BOTH were pending here at the same time (a single user
// action, e.g. a bulk operation firing N concurrent requests) — that is the
// single-action scope the modal copy already describes ("this write will be
// recorded as YOU performing it").
//
// A future improvement could re-prompt when describeRequest() differs from the
// in-flight description, or restrict coalescing to same-resource operations.
let inFlight: Promise<string | null> | null = null;

export function registerElevationPromptListener(cb: Listener): () => void {
  listener = cb;
  // Re-deliver any pending request to a fresh listener mount.
  if (pending) cb(pending);
  return () => { if (listener === cb) listener = null; };
}

export function promptElevationReason(actionDescription: string): Promise<string | null> {
  // Coalesce: a write that arrives while a prompt is already open joins the
  // existing prompt instead of cancelling it (the old behaviour silently
  // resolved the earlier caller with null, dropping its impersonation write).
  if (inFlight) return inFlight;

  inFlight = new Promise<string | null>((resolve) => {
    pending = {
      actionDescription,
      resolve: (reason) => {
        pending = null;
        inFlight = null;
        listener?.(null);
        resolve(reason);
      },
    };
    listener?.(pending);
  });
  return inFlight;
}

/** Test-only: clear module state between cases. */
export function __resetElevationPromptForTests(): void {
  pending = null;
  listener = null;
  inFlight = null;
}
