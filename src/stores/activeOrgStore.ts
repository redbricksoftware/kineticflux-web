import { create } from 'zustand';

/**
 * Holds the org the user has EXPLICITLY selected (e.g. via an org switcher) for
 * routes that show org-scoped data but don't carry `:orgId` in the URL
 * (`/flows`, `/home`, `/logs`, ...).
 *
 * Why this exists: `useActiveOrgId` otherwise falls back to the user's FIRST
 * non-null membership for those routes. A multi-org user then silently lands on
 * an ARBITRARY org with no signal (R15 MED). This store lets an explicit choice
 * win over that first-membership guess, while single-membership users (and
 * anyone who hasn't chosen) keep resolving exactly as before.
 *
 * Default `null` = "no explicit choice", so the fallback chain is unchanged
 * until something sets it. The setter is intentionally generic so a future org
 * switcher (outside this module) can write to it without further plumbing.
 *
 * Scope note: this is non-sensitive UI selection state, so an in-memory store
 * (cleared on reload) is the right home — see CLAUDE.md localStorage convention.
 */
interface ActiveOrgState {
  /** Org the user explicitly selected, or null when no explicit choice is active. */
  explicitOrgId: string | null;
  /** Set the explicit active org. Pass null to clear back to the fallback chain. */
  setExplicitOrgId(orgId: string | null): void;
}

export const useActiveOrgStore = create<ActiveOrgState>((set) => ({
  explicitOrgId: null,
  setExplicitOrgId(orgId) {
    set({ explicitOrgId: orgId });
  },
}));
