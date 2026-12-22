import type { DecodedAccessToken } from './jwt';

const KEY = 'kf-last-sign-in';

export interface SignIn {
  userId: string;
  /** By the clock of svc's database, in seconds. Never compared with the clock of this device. */
  startedAt?: number;
}

/** `iat` only for a server that does not send `auth_time` yet: the session is not younger than its token. */
export const signInOf = ({ sub, auth_time, iat }: DecodedAccessToken): SignIn => ({ userId: sub, startedAt: auth_time ?? iat });

/** Kept over the loading of the page, for this tab only. */
export function rememberSignIn({ userId, startedAt }: SignIn): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ userId, startedAt }));
  } catch { /* sessionStorage unavailable */ }
}

/**
 * Whether this session of somebody else began before the last sign-in that this
 * tab knows. One that began later is of the next person, whose sign-in it missed.
 * If a time is not known, svc is right.
 */
export function isFromBeforeLastSignIn({ userId, startedAt }: SignIn): boolean {
  try {
    const last = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as SignIn | null;
    if (last?.startedAt === undefined || startedAt === undefined) return false;
    return last.userId !== userId && startedAt <= last.startedAt;
  } catch {
    return false;
  }
}
