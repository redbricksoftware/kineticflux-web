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

export class CanceledByUserError extends Error {
  constructor() { super('Elevation canceled by user'); this.name = 'CanceledByUserError'; }
}

/** Test-only: clear module state between cases. */
export function __resetElevationPromptForTests(): void {
  pending = null;
  listener = null;
  inFlight = null;
}
