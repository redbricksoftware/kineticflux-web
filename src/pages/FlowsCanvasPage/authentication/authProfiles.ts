import type { Node } from '@xyflow/react';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';

export interface FlowConnectorAuthProfile {
  profileId: string;
  connectorVendor: string;
  name: string;
  fields: Record<string, string>;
  /** Legacy support for old saved graph shape. */
  secretRefId?: string;
  vertexIds?: string[];
}

export interface AuthNodeTarget {
  nodeId: string;
  vendor: string;
  fields: Record<string, string>;
  inputNamesByField?: Record<string, string>;
}

export interface ConnectorAuthInput {
  inputName: string;
  fieldKey: string;
  label: string;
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

/**
 * Generate a default profile name for a connector vendor.
 *
 * Intentionally language-neutral: uses only the vendor brand label (which is a
 * proper noun / brand identifier, not a translated word) plus an index suffix.
 * No English words (e.g. "Auth") are baked in so the stored name remains valid
 * in any locale. Migration-safe: existing profiles that were already saved
 * with the old "Brand Auth" pattern are not touched — only newly-created
 * default profiles receive the new naming scheme.
 */
export function getDefaultProfileName(vendor: string, index: number): string {
  const label = getConnectorLabel(vendor);
  return index <= 1 ? label : `${label} ${index}`;
}

function isSecretInput(input: InputDefinitionDTO): boolean {
  return input.type === InputTypeENUM.SECRET || input.type === InputTypeENUM.SECRET_FILE;
}

type InputWithAuth = InputDefinitionDTO & { auth?: { scope?: string; fieldKey?: string } };

export function getConnectorAuthInputs(
  manifest: ComponentManifestDTO | undefined,
): ConnectorAuthInput[] {
  if (!manifest || manifest.category !== ComponentCategoryENUM.CONNECTOR) return [];
  const metadataInputs: ConnectorAuthInput[] = [];
  const legacyInputs: ConnectorAuthInput[] = [];
  for (const input of manifest.inputs) {
    if (!isSecretInput(input)) continue;
    const auth = (input as InputWithAuth).auth;
    if (auth?.scope === 'connector' && auth.fieldKey) {
      metadataInputs.push({
        inputName: input.name,
        fieldKey: auth.fieldKey,
        label: input.displayName ?? input.name,
      });
      continue;
    }
    if (input.displayName === 'Authentication') {
      legacyInputs.push({
        inputName: input.name,
        fieldKey: input.name,
        label: input.displayName ?? input.name,
      });
    }
  }
  return [...metadataInputs, ...legacyInputs];
}

export function getAuthInputDefinition(
  manifest: ComponentManifestDTO | undefined,
): InputDefinitionDTO | undefined {
  const authInput = getConnectorAuthInputs(manifest)[0];
  if (!authInput || !manifest) return undefined;
  return manifest.inputs.find((input) => input.name === authInput.inputName);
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
    const authInputs = getConnectorAuthInputs(manifest);
    if (!manifest || authInputs.length === 0) continue;
    const fields: Record<string, string> = {};
    const inputNamesByField: Record<string, string> = {};
    for (const authInput of authInputs) {
      fields[authInput.fieldKey] =
        typeof data[authInput.inputName] === 'string' ? (data[authInput.inputName] as string) : '';
      inputNamesByField[authInput.fieldKey] = authInput.inputName;
    }
    targets.push({
      nodeId: node.id,
      vendor: manifest.vendor,
      fields,
      inputNamesByField,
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
            fields: { ...(profile.fields ?? {}) },
            vertexIds: (profile.vertexIds ?? []).filter((nodeId) => targetNodeIds.has(nodeId)),
          }))
        : [
            {
              profileId: createProfileId(),
              connectorVendor: vendor,
              name: getDefaultProfileName(vendor, 1),
              fields: {},
              vertexIds: vendorTargets.map((target) => target.nodeId),
            } satisfies FlowConnectorAuthProfile,
          ];

    for (const profile of seeded) {
      if (profile.secretRefId && Object.keys(profile.fields ?? {}).length === 0) {
        const firstFieldKey = Object.keys(vendorTargets[0]?.fields ?? {})[0];
        if (firstFieldKey) profile.fields = { [firstFieldKey]: profile.secretRefId };
      }
    }

    const assigned = new Set<string>();
    for (const profile of seeded) {
      for (const nodeId of profile.vertexIds ?? []) assigned.add(nodeId);
    }
    for (const target of vendorTargets) {
      if (assigned.has(target.nodeId)) continue;
      const byFields = seeded.find((profile) =>
        Object.entries(target.fields).some(([fieldKey, value]) => !!value && profile.fields?.[fieldKey] === value),
      );
      (byFields ?? seeded[0])!.vertexIds = unique([...(byFields ?? seeded[0])!.vertexIds ?? [], target.nodeId]);
      assigned.add(target.nodeId);
    }

    for (const target of vendorTargets) {
      const assignedProfile = seeded.find((profile) => (profile.vertexIds ?? []).includes(target.nodeId)) ?? seeded[0];
      if (!assignedProfile) continue;
      for (const [fieldKey, value] of Object.entries(target.fields)) {
        if (!assignedProfile.fields[fieldKey] && value) assignedProfile.fields[fieldKey] = value;
      }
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
      fields: {},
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

export function updateAuthProfileField(
  profiles: ReadonlyArray<FlowConnectorAuthProfile>,
  profileId: string,
  fieldKey: string,
  secretRefId: string,
): FlowConnectorAuthProfile[] {
  return profiles.map((profile) =>
    profile.profileId === profileId
      ? { ...profile, fields: { ...(profile.fields ?? {}), [fieldKey]: secretRefId } }
      : { ...profile },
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
  nodeFields: Record<string, string>,
): FlowConnectorAuthProfile | undefined {
  const vendorProfiles = profiles.filter((profile) => profile.connectorVendor === vendor);
  if (vendorProfiles.length === 0) return undefined;
  const byNode = vendorProfiles.find((profile) => (profile.vertexIds ?? []).includes(nodeId));
  if (byNode) return byNode;
  const byField = vendorProfiles.find((profile) =>
    Object.entries(nodeFields).some(([fieldKey, value]) => !!value && profile.fields?.[fieldKey] === value),
  );
  return byField ?? vendorProfiles[0];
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
      JSON.stringify(left.fields ?? {}) !== JSON.stringify(right.fields ?? {})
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
