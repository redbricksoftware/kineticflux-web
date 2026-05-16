import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { profileFromManifest, type CompatProfile } from '../handle-compat';

function isCompatible(selectedProfile: CompatProfile, candidateProfile: CompatProfile): boolean {
  for (const t of selectedProfile.outHandleTypes) {
    if (candidateProfile.inAccepts.has(t)) return true;
  }
  for (const t of candidateProfile.outHandleTypes) {
    if (selectedProfile.inAccepts.has(t)) return true;
  }
  return false;
}

export function computeCompatibleComponentIds(
  selectedNodes: ReadonlyArray<{ data: unknown }>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
): ReadonlySet<string> | null {
  if (selectedNodes.length === 0) return null;

  const selectedProfiles: CompatProfile[] = [];
  for (const n of selectedNodes) {
    const cid = (n.data as ComponentNodeData | undefined)?.componentId;
    if (!cid) continue;
    const m = manifestsById.get(cid);
    if (!m) continue;
    selectedProfiles.push(profileFromManifest(m));
  }
  if (selectedProfiles.length === 0) return new Set();

  const result = new Set<string>();
  for (const [cid, candidate] of manifestsById) {
    const candProfile = profileFromManifest(candidate);
    const compatibleWithAll = selectedProfiles.every((p) => isCompatible(p, candProfile));
    if (compatibleWithAll) result.add(cid);
  }
  return result;
}
