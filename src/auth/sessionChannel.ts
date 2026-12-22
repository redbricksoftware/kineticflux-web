import { useAuthStore } from './authStore';

/** All tabs share the session cookie, so what one tab does to the session is true for the others. */
export type SessionMessage =
  | { type: 'signed-out' }
  | { type: 'signed-in'; userId: string }
  | { type: 'impersonation-changed' };

let channel: BroadcastChannel | null = null;

/** Call once, when the app starts. Returns what stops it. */
export function listenToOtherTabs(): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  channel = new BroadcastChannel('kf-session');
  channel.onmessage = ({ data }: MessageEvent<SessionMessage>) => {
    const { user, leave } = useAuthStore.getState();
    if (!user) return; // nothing of a session on this page
    if (data.type === 'signed-out') leave('/login');
    else if (data.type === 'impersonation-changed' || data.userId !== user.userId) leave('/home');
  };
  return () => {
    channel?.close();
    channel = null;
  };
}

export function tellOtherTabs(message: SessionMessage): void {
  channel?.postMessage(message);
}
