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
  return () => subscribers.delete(cb);
}
