import type { ComponentManifestDTO } from '@kineticflux/shared-dto/dist/components/component.dto';
import { client } from '@/api/client';

export async function getComponents(orgId: string): Promise<ComponentManifestDTO[]> {
  const res = await client.get<ComponentManifestDTO[]>(`/organizations/${orgId}/components`);
  return res.data;
}

export type { ComponentManifestDTO };
