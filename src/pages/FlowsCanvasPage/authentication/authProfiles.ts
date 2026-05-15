import type { Node } from '@xyflow/react';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { ComponentCategoryENUM, InputTypeENUM } from '@kineticflux/shared-dto/dist/shared/enums';

export interface FlowConnectorAuthProfile {
  profileId: string;
  connectorVendor: string;
  name: string;
  secretRefId: string;
  vertexIds?: string[];
}

export interface AuthNodeTarget {
  nodeId: string;
  vendor: string;
  inputName: string;
  secretRefId: string;
}

interface NodeDataWithComponentId {
  componentId?: unknown;
  [key: string]: unknown;
}

function createProfileId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `auth-${Math.random().toString(36).slice(2, 10)}`;
}

export function getConnectorLabel(vendor: string): string {
  return vendor
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function getDefaultProfileName(vendor: string, index: number): string {
  const label = getConnectorLabel(vendor);
  return index <= 1 ? `${label} Auth` : `${label} Auth ${index}`;
}

export function getAuthInputDefinition(
  manifest: ComponentManifestDTO | undefined,
): InputDefinitionDTO | undefined {
  if (!manifest || manifest.category !== ComponentCategoryENUM.CONNECTOR) return undefined;
  return manifest.inputs.find(
    (input) =>
      (input.type === InputTypeENUM.SECRET || input.type === InputTypeENUM.SECRET_FILE) &&
      input.displayName === 'Authentication',
  );
}

export function deriveAuthNodeTargets(
  nodes: ReadonlyArray<Node>,
  manifestsById: ReadonlyMap<string, ComponentManifestDTO>,
): AuthNodeTarget[] {
  const targets: AuthNodeTarget[] = [];
  for (const node of nodes) {
    const data = (node.data ?? {}) as NodeDataWithComponentId;
    const componentId = typeof data.componentId === 'string' ? data.componentId : '';
    const manifest = manifestsById.get(componentId);
    const authInput = getAuthInputDefinition(manifest);
    if (!manifest || !authInput) continue;
    targets.push({
      nodeId: node.id,
      vendor: manifest.vendor,
      inputName: authInput.name,
      secretRefId: typeof data[authInput.name] === 'string' ? (data[authInput.name] as string) : '',
    });
  }
  return targets;
}

function unique<T>(arr: ReadonlyArray<T>): T[] {
  return Array.from(new Set(arr));
}

export function normalizeAuthProfiles(
  existingProfiles: ReadonlyArray<FlowConnectorAuthProfile> | undefined,
  targets: ReadonlyArray<AuthNodeTarget>,
): FlowConnectorAuthProfile[] {
  const byVendor = new Map<string, AuthNodeTarget[]>();
  for (const target of targets) {
    const list = byVendor.get(target.vendor) ?? [];
    list.push(target);
    byVendor.set(target.vendor, list);
  }

  const orderedVendors = Array.from(byVendor.keys());
  const existing = (existingProfiles ?? []).filter((profile) => byVendor.has(profile.connectorVendor));
  const result: FlowConnectorAuthProfile[] = [];

  for (const vendor of orderedVendors) {
    const vendorTargets = byVendor.get(vendor) ?? [];
    const targetNodeIds = new Set(vendorTargets.map((t) => t.nodeId));
    const vendorProfiles = existing.filter((profile) => profile.connectorVendor === vendor);
    const seeded =
      vendorProfiles.length > 0
        ? vendorProfiles.map((profile, index) => ({
            ...profile,
            name: profile.name?.trim() || getDefaultProfileName(vendor, index + 1),
            secretRefId: profile.secretRefId ?? '',
            vertexIds: (profile.vertexIds ?? []).filter((nodeId) => targetNodeIds.has(nodeId)),
          }))
        : [
            {
              profileId: createProfileId(),
              connectorVendor: vendor,
              name: getDefaultProfileName(vendor, 1),
              secretRefId: '',
              vertexIds: vendorTargets.map((target) => target.nodeId),
            } satisfies FlowConnectorAuthProfile,
          ];

    const assigned = new Set<string>();
    for (const profile of seeded) {
      for (const nodeId of profile.vertexIds ?? []) assigned.add(nodeId);
    }
    for (const target of vendorTargets) {
      if (assigned.has(target.nodeId)) continue;
      const bySecret = seeded.find((profile) => profile.secretRefId && profile.secretRefId === target.secretRefId);
      (bySecret ?? seeded[0])!.vertexIds = unique([...(bySecret ?? seeded[0])!.vertexIds ?? [], target.nodeId]);
      assigned.add(target.nodeId);
    }

    result.push(...seeded.map((profile) => ({ ...profile, vertexIds: unique(profile.vertexIds ?? []) })));
  }

  return result;
}

export function splitAuthProfile(
  profiles: ReadonlyArray<FlowConnectorAuthProfile>,
  vendor: string,
): FlowConnectorAuthProfile[] {
  const vendorProfiles = profiles.filter((profile) => profile.connectorVendor === vendor);
  return [
    ...profiles.map((profile) => ({ ...profile })),
    {
      profileId: createProfileId(),
      connectorVendor: vendor,
      name: getDefaultProfileName(vendor, vendorProfiles.length + 1),
      secretRefId: '',
      vertexIds: [],
    },
  ];
}

export function renameAuthProfile(
  profiles: ReadonlyArray<FlowConnectorAuthProfile>,
  profileId: string,
  name: string,
): FlowConnectorAuthProfile[] {
  const trimmed = name.trim();
  if (!trimmed) return profiles.map((profile) => ({ ...profile }));
  return profiles.map((profile) => (profile.profileId === profileId ? { ...profile, name: trimmed } : { ...profile }));
}

export function assignNodeToAuthProfile(
  profiles: ReadonlyArray<FlowConnectorAuthProfile>,
  vendor: string,
  nodeId: string,
  profileId: string,
): FlowConnectorAuthProfile[] {
  return profiles.map((profile) => {
    if (profile.connectorVendor !== vendor) return { ...profile, vertexIds: [...(profile.vertexIds ?? [])] };
    const withoutNode = (profile.vertexIds ?? []).filter((id) => id !== nodeId);
    if (profile.profileId === profileId) {
      return { ...profile, vertexIds: unique([...withoutNode, nodeId]) };
    }
    return { ...profile, vertexIds: withoutNode };
  });
}

export function updateAuthProfileSecret(
  profiles: ReadonlyArray<FlowConnectorAuthProfile>,
  profileId: string,
  secretRefId: string,
): FlowConnectorAuthProfile[] {
  return profiles.map((profile) =>
    profile.profileId === profileId ? { ...profile, secretRefId } : { ...profile },
  );
}

export function removeSplitAuthProfile(
  profiles: ReadonlyArray<FlowConnectorAuthProfile>,
  profileId: string,
): FlowConnectorAuthProfile[] {
  const target = profiles.find((profile) => profile.profileId === profileId);
  if (!target) return profiles.map((profile) => ({ ...profile }));
  const vendorProfiles = profiles.filter((profile) => profile.connectorVendor === target.connectorVendor);
  if (vendorProfiles.length <= 1) return profiles.map((profile) => ({ ...profile }));
  const primary = vendorProfiles[0];
  if (!primary || primary.profileId === target.profileId) return profiles.map((profile) => ({ ...profile }));

  const removedVertexIds = new Set(target.vertexIds ?? []);
  const next = profiles
    .filter((profile) => profile.profileId !== target.profileId)
    .map((profile) => ({ ...profile, vertexIds: [...(profile.vertexIds ?? [])] }));

  const merged = next.map((profile) => {
    if (profile.profileId !== primary.profileId) return profile;
    return {
      ...profile,
      vertexIds: unique([...(profile.vertexIds ?? []), ...removedVertexIds]),
    };
  });

  const vendorRemaining = merged.filter((profile) => profile.connectorVendor === target.connectorVendor);
  if (vendorRemaining.length === 1) {
    const only = vendorRemaining[0]!;
    return merged.map((profile) =>
      profile.profileId === only.profileId
        ? { ...profile, name: getDefaultProfileName(profile.connectorVendor, 1) }
        : profile,
    );
  }
  return merged;
}

export function getAssignedProfile(
  profiles: ReadonlyArray<FlowConnectorAuthProfile>,
  vendor: string,
  nodeId: string,
  secretRefId: string,
): FlowConnectorAuthProfile | undefined {
  const vendorProfiles = profiles.filter((profile) => profile.connectorVendor === vendor);
  if (vendorProfiles.length === 0) return undefined;
  const byNode = vendorProfiles.find((profile) => (profile.vertexIds ?? []).includes(nodeId));
  if (byNode) return byNode;
  const bySecret = vendorProfiles.find((profile) => profile.secretRefId && profile.secretRefId === secretRefId);
  return bySecret ?? vendorProfiles[0];
}

export function areAuthProfilesEqual(
  a: ReadonlyArray<FlowConnectorAuthProfile>,
  b: ReadonlyArray<FlowConnectorAuthProfile>,
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i]!;
    const right = b[i]!;
    if (
      left.profileId !== right.profileId ||
      left.connectorVendor !== right.connectorVendor ||
      left.name !== right.name ||
      left.secretRefId !== right.secretRefId
    ) {
      return false;
    }
    const leftIds = left.vertexIds ?? [];
    const rightIds = right.vertexIds ?? [];
    if (leftIds.length !== rightIds.length) return false;
    for (let j = 0; j < leftIds.length; j += 1) {
      if (leftIds[j] !== rightIds[j]) return false;
    }
  }
  return true;
}
