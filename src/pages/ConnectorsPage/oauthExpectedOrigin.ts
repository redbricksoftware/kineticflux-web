/**
 * The origin that an OAuth-callback `postMessage` event should originate
 * from. svc (not web) renders the callback HTML and posts back to the
 * opener, so this is the svc origin — derived from `VITE_API_BASE_URL`.
 *
 * Falls back to `window.location.origin` for the unusual case where the
 * env var is unset (e.g. svc and web served behind one ingress sharing an
 * origin). Without an origin check, any window in the browser could
 * fabricate a `{ type: 'slack-oauth' | 'google-oauth' | 'zendesk-oauth' | 'docusign-oauth' | 'outreach-oauth' }` message and steer
 * the UI into wiring an attacker-chosen connector instance.
 */
export function getOauthExpectedOrigin(): string {
  const base = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (base) {
    try {
      return new URL(base).origin;
    } catch {
      // Malformed env value — fall through to window.location.origin rather
      // than throw at module load.
    }
  }
  return window.location.origin;
}
