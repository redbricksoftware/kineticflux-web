export interface ElevationPromptRequest {
  actionDescription: string;
  resolve: (reason: string | null) => void;
}

type Listener = (req: ElevationPromptRequest | null) => void;

let pending: ElevationPromptRequest | null = null;
let listener: Listener | null = null;

export function registerElevationPromptListener(cb: Listener): () => void {
  listener = cb;
  // Re-deliver any pending request to a fresh listener mount.
  if (pending) cb(pending);
  return () => { if (listener === cb) listener = null; };
}

export function promptElevationReason(actionDescription: string): Promise<string | null> {
  return new Promise((resolve) => {
    if (pending) {
      // Only one modal at a time — reject the older request.
      pending.resolve(null);
    }
    pending = {
      actionDescription,
      resolve: (reason) => {
        pending = null;
        listener?.(null);
        resolve(reason);
      },
    };
    listener?.(pending);
  });
}

export class CanceledByUserError extends Error {
  constructor() { super('Elevation canceled by user'); this.name = 'CanceledByUserError'; }
}
