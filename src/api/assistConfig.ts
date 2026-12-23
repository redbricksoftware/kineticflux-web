import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssistOrgConfigViewDTO,
  UpdateAssistOrgConfigDTO,
} from '@kineticflux/shared-dto/assist/assistOrgConfig.entity';
import type {
  AssistPlatformConfigViewDTO,
  UpdateAssistPlatformConfigDTO,
} from '@kineticflux/shared-dto/assist/assistPlatformConfig.entity';
import type {
  AssistUserConfigViewDTO,
  UpdateAssistUserConfigDTO,
} from '@kineticflux/shared-dto/assist/assistUserConfig.dto';
import type { AssistProviderENUM } from '@kineticflux/shared-dto/enums/assistProvider.enum';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { showSaved } from '@/api/showSaved';

const PLATFORM_KEY = ['assistConfig', 'platform'] as const;
const ORG_KEY = (orgId: string) => ['assistConfig', 'org', orgId] as const;
const MODELS_KEY = ['assistConfig', 'models'] as const;
const ORG_MODELS_KEY = (orgId: string) => ['assistConfig', 'orgModels', orgId] as const;
const OLLAMA_MODELS_KEY = (baseUrl: string) => ['assistConfig', 'ollamaModels', baseUrl] as const;
const ORG_OLLAMA_MODELS_KEY = (orgId: string, baseUrl: string) => ['assistConfig', 'orgOllamaModels', orgId, baseUrl] as const;

export interface AssistModelEntry {
  id: string;
  label: string;
  provider: `${AssistProviderENUM}`;
  inputPricePerMTok: string;
  outputPricePerMTok: string;
}

export function usePlatformAssistConfig() {
  return useQuery({
    queryKey: PLATFORM_KEY,
    queryFn: async (): Promise<AssistPlatformConfigViewDTO> => {
      const res = await client.get<AssistPlatformConfigViewDTO>('/admin/assist-config');
      return res.data;
    },
  });
}

export function useAssistModels() {
  return useQuery({
    queryKey: MODELS_KEY,
    queryFn: async (): Promise<AssistModelEntry[]> => {
      const res = await client.get<AssistModelEntry[]>('/admin/assist-config/models');
      return res.data;
    },
    staleTime: 5 * 60_000,
  });
}

// Org-scoped model catalog — same curated registry as the platform endpoint,
// but readable by an org admin holding ASSIST_ORG_CONFIGURE (the platform
// `/admin/assist-config/models` route 403s for non-platform-admins, which left
// the org "use our own key" model dropdown empty and unsavable).
export function useOrgAssistModels(orgId: string) {
  return useQuery({
    queryKey: ORG_MODELS_KEY(orgId),
    queryFn: async (): Promise<AssistModelEntry[]> => {
      const res = await client.get<AssistModelEntry[]>(`/organizations/${orgId}/assist-config/models`);
      return res.data;
    },
    enabled: Boolean(orgId),
    staleTime: 5 * 60_000,
  });
}

export function useUpdatePlatformAssistConfig() {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (body: UpdateAssistPlatformConfigDTO): Promise<AssistPlatformConfigViewDTO> => {
      const res = await client.patch<AssistPlatformConfigViewDTO>('/admin/assist-config', body);
      return res.data;
    },
    onSuccess: (saved) => {
      showSaved(qc, PLATFORM_KEY, saved);
      return Promise.all([
        qc.invalidateQueries({ queryKey: PLATFORM_KEY }),
        qc.invalidateQueries({ queryKey: AVAILABILITY_KEY }),
      ]);
    },
  });
}

export function useOllamaModels(baseUrl: string, enabled: boolean) {
  return useQuery({
    queryKey: OLLAMA_MODELS_KEY(baseUrl),
    queryFn: async (): Promise<string[]> => {
      const res = await client.get<{ models: string[] }>(
        `/admin/assist-config/ollama-models?baseUrl=${encodeURIComponent(baseUrl)}`,
      );
      return res.data.models;
    },
    enabled,
    staleTime: 30_000,
  });
}

export function useOrgOllamaModels(orgId: string, baseUrl: string, enabled: boolean) {
  return useQuery({
    queryKey: ORG_OLLAMA_MODELS_KEY(orgId, baseUrl),
    queryFn: async (): Promise<string[]> => {
      const res = await client.get<{ models: string[] }>(
        `/organizations/${orgId}/assist-config/ollama-models?baseUrl=${encodeURIComponent(baseUrl)}`,
      );
      return res.data.models;
    },
    enabled: Boolean(orgId) && enabled,
    staleTime: 30_000,
  });
}

export function useOrgAssistConfig(orgId: string | undefined) {
  return useQuery({
    queryKey: orgId ? ORG_KEY(orgId) : ['assistConfig', 'org', '__none__'],
    queryFn: async (): Promise<AssistOrgConfigViewDTO> => {
      const res = await client.get<AssistOrgConfigViewDTO>(`/organizations/${orgId}/assist-config`);
      return res.data;
    },
    enabled: Boolean(orgId),
  });
}

export function useUpdateOrgAssistConfig(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (body: UpdateAssistOrgConfigDTO): Promise<AssistOrgConfigViewDTO> => {
      const res = await client.patch<AssistOrgConfigViewDTO>(`/organizations/${orgId}/assist-config`, body);
      return res.data;
    },
    onSuccess: (saved) => {
      showSaved(qc, ORG_KEY(orgId), saved);
      return Promise.all([
        qc.invalidateQueries({ queryKey: ORG_KEY(orgId) }),
        qc.invalidateQueries({ queryKey: AVAILABILITY_KEY }),
      ]);
    },
  });
}

export interface AssistAvailability {
  available: boolean;
  reason: 'disabled' | 'platform_not_configured' | 'org_not_configured' | null;
}

const AVAILABILITY_KEY = ['assistConfig', 'availability'] as const;

/** Every member may read this, unlike the configuration. */
export function useAssistAvailabilityQuery(orgId: string | undefined) {
  return useQuery({
    queryKey: [...AVAILABILITY_KEY, orgId ?? '__none__'],
    queryFn: async (): Promise<Record<'mine' | 'org', AssistAvailability>> => {
      const res = await client.get<Record<'mine' | 'org', AssistAvailability>>(
        `/organizations/${orgId}/assist-config/me/availability`,
      );
      return res.data;
    },
    enabled: Boolean(orgId),
  });
}

const MY_KEY = (orgId: string) => ['assistConfig', 'me', orgId] as const;
const MY_MODELS_KEY = (orgId: string) => ['assistConfig', 'myModels', orgId] as const;

// Same catalog again, on the route a member without ASSIST_ORG_CONFIGURE can read.
export function useMyAssistModels(orgId: string) {
  return useQuery({
    queryKey: MY_MODELS_KEY(orgId),
    queryFn: async (): Promise<AssistModelEntry[]> => {
      const res = await client.get<AssistModelEntry[]>(`/organizations/${orgId}/assist-config/me/models`);
      return res.data;
    },
    enabled: Boolean(orgId),
    staleTime: 5 * 60_000,
  });
}

export function useMyAssistConfig(orgId: string | undefined) {
  return useQuery({
    queryKey: orgId ? MY_KEY(orgId) : ['assistConfig', 'me', '__none__'],
    queryFn: async (): Promise<AssistUserConfigViewDTO> => {
      const res = await client.get<AssistUserConfigViewDTO>(`/organizations/${orgId}/assist-config/me`);
      return res.data;
    },
    enabled: Boolean(orgId),
  });
}

export function useUpdateMyAssistConfig(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (body: UpdateAssistUserConfigDTO): Promise<AssistUserConfigViewDTO> => {
      const res = await client.patch<AssistUserConfigViewDTO>(`/organizations/${orgId}/assist-config/me`, body);
      return res.data;
    },
    onSuccess: (saved) => {
      showSaved(qc, MY_KEY(orgId), saved);
      return Promise.all([
        qc.invalidateQueries({ queryKey: MY_KEY(orgId) }),
        qc.invalidateQueries({ queryKey: AVAILABILITY_KEY }),
      ]);
    },
  });
}

export function useDeleteMyAssistConfig(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (): Promise<void> => {
      await client.delete(`/organizations/${orgId}/assist-config/me`);
    },
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: MY_KEY(orgId) }),
        qc.invalidateQueries({ queryKey: AVAILABILITY_KEY }),
      ]),
  });
}
