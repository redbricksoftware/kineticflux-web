import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { client } from '@/api/client';

/** `null` for no organization: a platform administrator only. */
export async function getComponents(orgId: string | null): Promise<ComponentManifestDTO[]> {
  const res = await client.get<ComponentManifestDTO[]>(orgId === null ? '/admin/components' : `/organizations/${orgId}/components`);
  return res.data;
}

export type { ComponentManifestDTO };
