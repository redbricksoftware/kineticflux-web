import { useEffect, useCallback } from 'react';
import { getOauthExpectedOrigin } from './oauthExpectedOrigin';

/**
 * Shared OAuth-popup open + postMessage-listen + cleanup logic.
 *
 * Security properties preserved:
 * - postMessage origin is validated against the expected svc origin derived
 *   from VITE_API_BASE_URL (see oauthExpectedOrigin.ts).
 * - postMessage payload shape is validated before calling onSuccess/onError.
 * - No tokens or PII are written to localStorage.
 *
 * The caller is responsible for validating the authorizeUrl with
 * `isSafeSignedUrl` before passing it to `openPopup`.
 *
 * Note: noopener/noreferrer cannot be set on the popup window because the
 * OAuth callback page uses window.opener.postMessage() to return the result.
 * Setting noopener would leave the popup with no window.opener reference and
 * the postMessage handshake would silently fail.
 */

export interface OauthPopupOptions<T> {
  /**
   * The postMessage event `data.type` value to filter for.
   * e.g. `'slack-oauth'`, `'google-oauth'`, `'zendesk-oauth'`.
   */
  messageType: string;

  /**
   * Validate and extract the success payload from a matching postMessage
   * whose `ok` field is `true`. Return the extracted value on success or
   * `null` to treat as malformed (no callback fired).
   */
  extractSuccess: (data: unknown) => T | null;

  /** Called when a valid success postMessage is received. */
  onSuccess: (payload: T) => void;

  /**
   * Called when a failure postMessage is received (ok === false).
   * The `message` field from the payload is passed when present.
   */
  onError: (message: string) => void;
}

/**
 * Registers a postMessage listener for the given OAuth message type and
 * returns an `openPopup` function that opens a centered popup window.
 *
 * The caller MUST validate the authorizeUrl with `isSafeSignedUrl` before
 * calling `openPopup` — this hook does not repeat that check.
 *
 * Cleanup (removeEventListener) runs when the component unmounts or when
 * dependencies change.
 */
export function useOauthPopup<T>(
  opts: OauthPopupOptions<T>,
): {
  /**
   * Open a centered popup window for the given URL. Returns the Window object
   * on success or null if the browser blocked the popup.
   *
   * Pre-condition: the caller must have already validated authorizeUrl with
   * `isSafeSignedUrl`.
   */
  openPopup: (authorizeUrl: string, windowName: string) => Window | null;
} {
  const { messageType, extractSuccess, onSuccess, onError } = opts;

  useEffect(() => {
    const expectedOrigin = getOauthExpectedOrigin();

    function onMessage(event: MessageEvent) {
      // Defense-in-depth: svc's callback page uses targetOrigin=WEB_ORIGIN so
      // only us should ever receive it, but a misconfigured svc (or a
      // fabricated message from another opener) could still land here. Drop
      // anything whose sender origin isn't the svc we know.
      if (event.origin !== expectedOrigin) return;
      const data = event.data as
        | ({ type?: string; ok?: boolean; message?: string } & Record<string, unknown>)
        | undefined;
      if (!data || data.type !== messageType) return;

      if (data.ok === true) {
        const payload = extractSuccess(data);
        if (payload !== null) {
          onSuccess(payload);
        }
      } else if (data.ok === false) {
        const msg = typeof data.message === 'string' ? data.message : '';
        onError(msg);
      }
    }

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [messageType, extractSuccess, onSuccess, onError]);

  const openPopup = useCallback((authorizeUrl: string, windowName: string): Window | null => {
    const w = 600;
    const h = 720;
    const left = window.screenX + (window.outerWidth - w) / 2;
    const top = window.screenY + (window.outerHeight - h) / 2;
    return window.open(
      authorizeUrl,
      windowName,
      `width=${w},height=${h},left=${left},top=${top}`,
    );
  }, []);

  return { openPopup };
}
