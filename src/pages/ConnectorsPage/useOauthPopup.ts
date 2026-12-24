import { useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getOauthExpectedOrigin } from './oauthExpectedOrigin';

/** Why svc did not renew a connection (signInAgainRefused.exception.ts there), with keys of `errors`. */
const REFUSALS: Readonly<Record<string, string>> = {
  SIGN_IN_OTHER_ACCOUNT: 'signInOtherAccount',
  SIGN_IN_ACCOUNT_UNKNOWN: 'signInAccountUnknown',
  SIGN_IN_CONNECTION_GONE: 'signInConnectionGone',
};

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
   * The `message` field from the payload is passed when present, or our own words
   * for a sign-in that could not renew its connection (svc-1037-01).
   * Also called with `canceledMessage` when the user closes the popup window
   * before completing OAuth.
   */
  onError: (message: string) => void;

  /**
   * Message to pass to `onError` when the user closes the popup window
   * without completing OAuth. If not provided, popup closure is silently
   * ignored (matching the original behaviour).
   */
  canceledMessage?: string;
}

/**
 * Registers a postMessage listener for the given OAuth message type and
 * returns an `openPopup` function that opens a centered popup window.
 *
 * The caller MUST validate the authorizeUrl with `isSafeSignedUrl` before
 * calling `openPopup` — this hook does not repeat that check.
 *
 * When `canceledMessage` is provided, a 500 ms poll detects if the user
 * closes the popup without completing OAuth and fires `onError` once.
 * The poll is cleared when a postMessage arrives or on component unmount.
 *
 * Cleanup (removeEventListener + clearInterval) runs when the component
 * unmounts or when dependencies change.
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
  const { messageType, extractSuccess, onSuccess, onError, canceledMessage } = opts;

  const { t } = useTranslation('errors');

  // Refs so the interval cleanup can reach the current callbacks/interval
  // without stale-closure issues.
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onErrorRef = useRef(onError);
  const canceledMessageRef = useRef(canceledMessage);
  useEffect(() => {
    onErrorRef.current = onError;
    canceledMessageRef.current = canceledMessage;
  }, [onError, canceledMessage]);

  function clearPoll() {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }

  // WEB-BUG-006: the poll teardown lives in its OWN unmount-only effect,
  // separate from the message-listener effect below. Callers pass
  // extractSuccess/onSuccess/onError as fresh inline closures each render
  // (e.g. ConnectWithSlackButton), so that effect tears down and re-subscribes
  // on every render — including a refetchOnWindowFocus-triggered render while
  // the popup is open. Running clearPoll() from THAT effect's cleanup (as it
  // used to) killed the popup-close poll on any such re-render, so closing the
  // popup afterward never fired canceledMessage — the UI was left silently
  // stuck, the exact failure the poll exists to catch.
  useEffect(() => clearPoll, []);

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

      // A postMessage arrived — stop polling regardless of outcome.
      clearPoll();

      if (data.ok === true) {
        const payload = extractSuccess(data);
        if (payload !== null) {
          onSuccess(payload);
        }
      } else if (data.ok === false) {
        const { code, connection, account } = data;
        const msg = typeof data.message === 'string' ? data.message : '';
        onError(typeof code === 'string' && Object.hasOwn(REFUSALS, code) ? t(REFUSALS[code]!, { connection, account }) : msg);
      }
    }

    window.addEventListener('message', onMessage);
    // NOTE: intentionally does NOT clearPoll() here — this effect re-runs on
    // every render where the caller passes new extractSuccess/onSuccess/
    // onError identities, and the poll's lifecycle is independent of the
    // listener's (see the dedicated unmount-only effect above).
    return () => {
      window.removeEventListener('message', onMessage);
    };
  }, [messageType, extractSuccess, onSuccess, onError, t]);

  const openPopup = useCallback((authorizeUrl: string, windowName: string): Window | null => {
    const w = 600;
    const h = 720;
    const left = window.screenX + (window.outerWidth - w) / 2;
    const top = window.screenY + (window.outerHeight - h) / 2;
    const popup = window.open(
      authorizeUrl,
      windowName,
      `width=${w},height=${h},left=${left},top=${top}`,
    );

    // If a canceled message is configured, poll for the popup closing so we
    // can surface an error instead of leaving the UI in a silent stuck state.
    if (popup && canceledMessageRef.current) {
      clearPoll(); // clear any prior poll (e.g. re-open after blocked)
      intervalRef.current = setInterval(() => {
        if (popup.closed) {
          clearPoll();
          onErrorRef.current(canceledMessageRef.current!);
        }
      }, 500);
    }

    return popup;
  }, []);

  return { openPopup };
}
