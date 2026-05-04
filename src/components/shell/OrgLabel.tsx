import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useGetOrg } from '@/api/organizations/useGetOrg';

/**
 * Shows the active organization name in the topbar, or hides itself on
 * platform-level routes (/admin/users, /admin/organizations list,
 * /settings/profile, ...). Active org resolution lives in useActiveOrgId.
 */
export function OrgLabel() {
  const activeOrgId = useActiveOrgId();
  const { data: org } = useGetOrg(activeOrgId ?? undefined);

  if (!activeOrgId) return null;

  const label = org?.name ?? '…';
  return (
    <div className="rounded-md border border-border bg-bg px-3 py-1 text-xs text-fg">
      🏢 {label}
    </div>
  );
}
