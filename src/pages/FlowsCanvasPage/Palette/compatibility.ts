import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { profileFromManifest, wireTypeSatisfies, type CompatProfile } from '../handle-compat';

function isCompatible(selectedProfile: CompatProfile, candidateProfile: CompatProfile): boolean {
  // wireTypeSatisfies (not raw Set membership) so scalar outputs (number /
  // boolean / string) count as compatible with json-accepting inputs — the
  // same rule buildIsValidConnection enforces at drag time.
  for (const t of selectedProfile.outHandleTypes) {
    if (wireTypeSatisfies(t, [...candidateProfile.inAccepts])) return true;
  }
  for (const t of candidateProfile.outHandleTypes) {
    if (wireTypeSatisfies(t, [...selectedProfile.inAccepts])) return true;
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
