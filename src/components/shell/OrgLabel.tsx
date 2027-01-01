import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useActiveOrgId } from '@/auth/useActiveOrgId';
import { useAuthStore } from '@/auth/authStore';
import { useGetOrg } from '@/api/organizations/useGetOrg';
import { ORG_NAME_KEY_PREFIX } from '@/lib/signedInTabStorage';
import { OrgSwitcherModal } from './OrgSwitcherModal';
import { MemberOrgSwitcherModal } from './MemberOrgSwitcherModal';

function readCachedOrgName(orgId: string): string | null {
  try {
    return sessionStorage.getItem(`${ORG_NAME_KEY_PREFIX}${orgId}`);
  } catch {
    return null;
  }
}

function writeCachedOrgName(orgId: string, name: string): void {
  try {
    sessionStorage.setItem(`${ORG_NAME_KEY_PREFIX}${orgId}`, name);
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

/**
 * Shows the active organization name in the topbar, or hides itself on
 * platform-level routes (/admin/users, /admin/organizations list,
 * /settings/profile, ...). Active org resolution lives in useActiveOrgId.
 *
 * For platform admins, the label is rendered as a button that opens the
 * cross-org switcher modal (§6.2). Non-admins keep the static label.
 */
export function OrgLabel() {
  const { t } = useTranslation('common');
  const activeOrgId = useActiveOrgId();
  const { data: org } = useGetOrg(activeOrgId ?? undefined);
  const isPlatformAdmin = useAuthStore((s) => s.hasPermission(null, PermissionENUM.PLATFORM_ADMIN));
  // Select the array by reference so zustand's Object.is render gate fires
  // only when memberships actually change.
  const userPermissions = useAuthStore((s) => s.userPermissions);
  const memberOrgCount = useMemo(
    () =>
      new Set(userPermissions.flatMap((e) => (e.organizationId ? [e.organizationId] : []))).size,
    [userPermissions],
  );
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [memberSwitcherOpen, setMemberSwitcherOpen] = useState(false);

  useEffect(() => {
    if (activeOrgId && org?.name) {
      writeCachedOrgName(activeOrgId, org.name);
    }
  }, [activeOrgId, org?.name]);

  if (!activeOrgId) return null;

  const label = org?.name ?? readCachedOrgName(activeOrgId) ?? '…';

  if (isPlatformAdmin) {
    return (
      <>
        <button
          type="button"
          onClick={() => setSwitcherOpen(true)}
          aria-label={t('orgSwitcher.trigger.ariaLabel')}
          aria-haspopup="dialog"
          className="flex min-w-0 max-w-[8.5rem] items-center gap-1 rounded-md border border-border bg-bg px-2 py-1 text-xs text-fg hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring sm:max-w-[14rem] sm:px-3 md:max-w-none"
        >
          <span className="truncate"><span aria-hidden="true">🏢</span> {label}</span>
          <ChevronDown className="h-3 w-3 shrink-0 text-muted-fg" aria-hidden />
        </button>
        <OrgSwitcherModal
          open={switcherOpen}
          onClose={() => setSwitcherOpen(false)}
          currentOrgId={activeOrgId}
        />
      </>
    );
  }

  if (memberOrgCount >= 2) {
    return (
      <>
        <button
          type="button"
          onClick={() => setMemberSwitcherOpen(true)}
          aria-label={t('orgSwitcher.trigger.ariaLabel')}
          aria-haspopup="dialog"
          className="flex min-w-0 max-w-[8.5rem] items-center gap-1 rounded-md border border-border bg-bg px-2 py-1 text-xs text-fg hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring sm:max-w-[14rem] sm:px-3 md:max-w-none"
        >
          <span className="truncate"><span aria-hidden="true">🏢</span> {label}</span>
          <ChevronDown className="h-3 w-3 shrink-0 text-muted-fg" aria-hidden />
        </button>
        <MemberOrgSwitcherModal
          open={memberSwitcherOpen}
          onClose={() => setMemberSwitcherOpen(false)}
          currentOrgId={activeOrgId}
        />
      </>
    );
  }

  return (
    <div className="min-w-0 max-w-[8.5rem] truncate rounded-md border border-border bg-bg px-2 py-1 text-xs text-fg sm:max-w-[14rem] sm:px-3 md:max-w-none">
      <span aria-hidden="true">🏢</span> {label}
    </div>
  );
}
