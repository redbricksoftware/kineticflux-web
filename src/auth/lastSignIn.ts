import type { DecodedAccessToken } from './jwt';

const KEY = 'kf-last-sign-in';

export interface SignIn {
  userId: string;
  /** By the clock of svc's database, in seconds. Never compared with the clock of this device. */
  startedAt?: number;
}

/** `iat` only for a server that does not send `auth_time` yet: the session is not younger than its token. */
export const signInOf = ({ sub, auth_time, iat }: DecodedAccessToken): SignIn => ({ userId: sub, startedAt: auth_time ?? iat });

/**
 * If the storage of the browser is full or switched off, it is kept in the name
 * of the window: that too is of this tab only and outlives the loading of the
 * page, which a sign-in in place of somebody else does (web-910-12).
 */
const NAME = `${KEY}:`;

/** Kept over the loading of the page, for this tab only. */
export function rememberSignIn({ userId, startedAt }: SignIn): void {
  const value = JSON.stringify({ userId, startedAt });
  try {
    sessionStorage.setItem(KEY, value);
    if (window.name.startsWith(NAME)) window.name = '';
  } catch {
    window.name = NAME + value;
  }
}

/** For a session that did not begin in this tab: this tab may have missed the message of its sign-in. */
export function rememberIfNewer(session: SignIn): void {
  const last = lastSignIn();
  if (session.startedAt !== undefined && !(last?.startedAt !== undefined && last.startedAt >= session.startedAt)) rememberSignIn(session);
}

function lastSignIn(): SignIn | null {
  try {
    const value = window.name.startsWith(NAME) ? window.name.slice(NAME.length) : sessionStorage.getItem(KEY);
    return JSON.parse(value ?? 'null') as SignIn | null;
  } catch {
    return null;
  }
}

/**
 * Whether this session of somebody else began before the last sign-in that this
 * tab knows. One that began later is of the next person, whose sign-in it missed.
 * If a time is not known, svc is right.
 */
export function isFromBeforeLastSignIn({ userId, startedAt }: SignIn): boolean {
  const last = lastSignIn();
  if (last?.startedAt === undefined || startedAt === undefined) return false;
  return last.userId !== userId && startedAt <= last.startedAt;
}
