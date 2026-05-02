import { useAuthStore } from '@/auth/authStore';

/**
 * Static label in v1 — no dropdown switcher yet (per spec §2 / §6).
 * Shows whether the user has an org-scoped membership; the real org name
 * comes from a future `GET /organizations` lookup when the switcher lands.
 */
export function OrgLabel() {
  const userPermissions = useAuthStore((s) => s.userPermissions);
  const primary = userPermissions.find((e) => e.organizationId !== null);
  const label = primary ? 'Active organization' : 'No org';
  return (
    <div className="rounded-md border border-border bg-bg px-3 py-1 text-xs text-fg">
      🏢 {label}
    </div>
  );
}
