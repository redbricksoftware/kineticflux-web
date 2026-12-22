/**
 * Loads a page anew. For the end of a session (authStore's `leave`): with the
 * document go the cached data, the stores, drafts, open streams and running
 * requests, also those that nobody has written yet.
 */
export function loadPage(to: string): void {
  // After React has unmounted the page, so that no "unsaved changes" prompt can keep it.
  setTimeout(() => window.location.replace(to), 0);
}

/** The login page, which leads back to where the person was when the session expired. */
export function loginPageForReturn(): string {
  return `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}

/** The Back button can bring back a page as it was left, which is blank. Call once, when the app starts. */
export function reloadWhenBroughtBack(isLeaving: () => boolean): void {
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && isLeaving()) window.location.reload();
  });
}
