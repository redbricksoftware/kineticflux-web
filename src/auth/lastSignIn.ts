const KEY = 'kf-last-sign-in';
/** Longer than any refresh that was running at the sign-in. Later, svc is right: this tab may have slept through another sign-in. */
const COUNTS_FOR_MS = 60_000;

/** Kept over the loading of the page, for this tab only. */
export function rememberSignIn(userId: string): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ userId, at: Date.now() }));
  } catch { /* sessionStorage unavailable */ }
}

/** Whether somebody else has just signed in, so that an answer for `userId` is one from before. */
export function isFromBeforeSignIn(userId: string): boolean {
  try {
    const last = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { userId: string; at: number } | null;
    return last !== null && last.userId !== userId && Date.now() - last.at < COUNTS_FOR_MS;
  } catch {
    return false;
  }
}
