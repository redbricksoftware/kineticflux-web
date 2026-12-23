import { useAuthStore } from './authStore';
import { rememberSignIn, type SignIn } from './lastSignIn';

/** All tabs share the session cookie, so what one tab does to the session is true for the others. */
export type SessionMessage =
  | { type: 'signed-out' }
  | ({ type: 'signed-in' } & SignIn)
  | { type: 'impersonation-changed' };

let channel: BroadcastChannel | null = null;

/**
 * Call once, before anything asks for the session. Returns what stops it.
 * While a page without a session refreshes, it cannot know yet whether a message
 * is about the session it is getting. So it keeps the last one, which says how
 * things are now, until it has the answer. It does not leave at once: the answer
 * may bring a new cookie, which would be lost with the request.
 */
export function listenToOtherTabs(): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  let kept: SessionMessage | null = null;
  const obey = (message: SessionMessage) => {
    const { user, isRefreshing, leave } = useAuthStore.getState();
    if (!user) kept = isRefreshing ? message : null;
    else if (message.type === 'signed-out') leave('/login');
    else if (message.type === 'impersonation-changed' || message.userId !== user.userId) leave('/home');
  };
  channel = new BroadcastChannel('kf-session');
  channel.onmessage = ({ data }: MessageEvent<SessionMessage>) => {
    if (data.type === 'signed-in') rememberSignIn(data);
    obey(data);
  };
  const unsubscribe = useAuthStore.subscribe(({ isRefreshing }) => {
    if (isRefreshing || !kept) return;
    const message = kept;
    kept = null;
    obey(message);
  });
  return () => {
    unsubscribe();
    channel?.close();
    channel = null;
  };
}

export function tellOtherTabs(message: SessionMessage): void {
  channel?.postMessage(message);
}
