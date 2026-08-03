// WEB-SEC-004: this cache is DISPLAY-ONLY (ImpersonationBanner's "recently
// justified" echo). It has no bearing on authorization — the axios request
// interceptor (api/client.ts) never reads it to decide whether to prompt for
// a new elevation reason; every mutating write always prompts fresh (or joins
// an already-open prompt for a genuinely concurrent write — see
// elevationPrompt.ts). Do not reintroduce a read path here that lets a stale
// reason silently justify a later, unrelated write.
export const ELEVATION_REASON_DISPLAY_TTL_MS = 30_000;

type CachedElevation = { reason: string; expiresAt: number };

let cached: CachedElevation | null = null;
const subscribers = new Set<() => void>();

function notify(): void {
  for (const cb of subscribers) cb();
}

export function setCachedElevationReason(reason: string, ttlMs: number): void {
  cached = { reason, expiresAt: Date.now() + ttlMs };
  notify();
}

export function getCachedElevationReason(): CachedElevation | null {
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    cached = null;
    return null;
  }
  return cached;
}

export function clearCachedElevationReason(): void {
  if (cached === null) return;
  cached = null;
  notify();
}

export function subscribeElevationCache(cb: () => void): () => void {
  subscribers.add(cb);
  // Wrap in a block body so the unsubscribe returns void, not the boolean from
  // Set.delete (the declared `() => void` masked the leaked return value).
  return () => {
    subscribers.delete(cb);
  };
}
