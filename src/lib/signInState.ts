const SOON_MS = 14 * 24 * 60 * 60 * 1000;

export type SignInState = { kind: 'over' } | { kind: 'endsSoon'; at: Date };

/**
 * Whether the person who signed in for a connection has to do so again: the vendor refused to renew it
 * (`signInRefusedAt`), or it ends at a time that nothing can move (`signInEndsAt`). Undefined when all is well.
 */
export function signInStateOf(metadata: Readonly<Record<string, unknown>> | null | undefined, now = Date.now()): SignInState | undefined {
  if (typeof metadata?.['signInRefusedAt'] === 'string') return { kind: 'over' };
  // Credentials that were entered by hand since are no longer of that sign-in: svc takes the account away then, but not the time.
  const endsAt = (metadata?.['oauthAccountId'] ?? null) === null ? undefined : metadata?.['signInEndsAt'];
  const at = typeof endsAt === 'string' ? new Date(endsAt) : undefined;
  if (!at || Number.isNaN(at.getTime())) return undefined;
  if (at.getTime() <= now) return { kind: 'over' };
  return at.getTime() - now <= SOON_MS ? { kind: 'endsSoon', at } : undefined;
}
