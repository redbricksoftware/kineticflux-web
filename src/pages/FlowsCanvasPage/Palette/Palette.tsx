import { useEffect, useMemo, useState } from 'react';
import type { Node } from '@xyflow/react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { useAuthStore } from '@/auth/authStore';
import { useComponentManifests } from './useComponentManifests';
import { PaletteRail } from './PaletteRail';
import { PaletteDrawer } from './PaletteDrawer';
import { computeCompatibleComponentIds } from './compatibility';

interface Props {
  selectedNodes?: ReadonlyArray<Node>;
  manifestsById?: ReadonlyMap<string, ComponentManifestDTO>;
}

export function Palette({ selectedNodes = [], manifestsById }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [manualOverride, setManualOverride] = useState(false);

  const orgId = useAuthStore(
    (s) => s.userPermissions.find((p) => p.organizationId !== null)?.organizationId ?? '',
  );
  const { data: manifests } = useComponentManifests(orgId);

  // Reset manual override whenever the underlying selection changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setManualOverride(false);
  }, [selectedNodes]);

  const fallbackManifestsById = useMemo(
    () => new Map((manifests ?? []).map((m) => [m.componentId, m])),
    [manifests],
  );
  const effectiveManifestsById = manifestsById ?? fallbackManifestsById;

  const compatibleIds = useMemo(() => {
    if (manualOverride) return null;
    return computeCompatibleComponentIds(selectedNodes, effectiveManifestsById);
  }, [manualOverride, selectedNodes, effectiveManifestsById]);

  return (
    <div className="flex h-full">
      <PaletteRail isOpen={isOpen} onToggle={() => setIsOpen((v) => !v)} />
      {isOpen && (
        <PaletteDrawer
          manifests={manifests ?? []}
          compatibleIds={compatibleIds}
          onShowAll={() => setManualOverride(true)}
        />
      )}
    </div>
  );
}
