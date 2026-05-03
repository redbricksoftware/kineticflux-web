import { useState } from 'react';
import { useAuthStore } from '@/auth/authStore';
import { useComponentManifests } from './useComponentManifests';
import { PaletteRail } from './PaletteRail';
import { PaletteDrawer } from './PaletteDrawer';

export function Palette() {
  const [isOpen, setIsOpen] = useState(false);
  const orgId = useAuthStore(
    (s) => s.userPermissions.find((p) => p.organizationId !== null)?.organizationId ?? '',
  );
  const { data: manifests } = useComponentManifests(orgId);

  return (
    <div className="flex h-full">
      <PaletteRail isOpen={isOpen} onToggle={() => setIsOpen((v) => !v)} />
      {isOpen && <PaletteDrawer manifests={manifests ?? []} />}
    </div>
  );
}
