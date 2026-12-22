import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ConnectorOauthAppViewDTO,
  UpsertConnectorOauthAppDTO,
} from '@kineticflux/shared-dto/connectors/connectorOauthApp.dto';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';

/**
 * Platform-level OAuth app credentials, one row per connector vendor.
 * Requires `CONNECTOR_APP_CONFIGURE` (PLATFORM_ADMIN holds it).
 *
 * `updatedAt` is re-typed as a string because that is what actually arrives:
 * the shared DTO describes the svc-side view BEFORE serialization, where the
 * column is still a `Date`. Over JSON it is an ISO string (or null), so the
 * DTO's `Date` would be a lie at every call site that formats it.
 */
export type ConnectorAppRow = Omit<ConnectorOauthAppViewDTO, 'updatedAt'> & {
  updatedAt: string | null;
};

export type { UpsertConnectorOauthAppDTO };

export const connectorAppsQueryKey = ['connectorApps'] as const;

function byVendor(a: ConnectorAppRow, b: ConnectorAppRow): number {
  return a.vendor.localeCompare(b.vendor);
}

export function useConnectorApps() {
  return useQuery({
    queryKey: connectorAppsQueryKey,
    queryFn: async (): Promise<ConnectorAppRow[]> => {
      const res = await client.get<ConnectorAppRow[]>('/admin/connector-apps');
      return res.data;
    },
  });
}

export function useUpsertConnectorApp() {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async ({
      vendor,
      body,
    }: {
      vendor: string;
      body: UpsertConnectorOauthAppDTO;
    }): Promise<ConnectorAppRow> => {
      const res = await client.put<ConnectorAppRow>(
        `/admin/connector-apps/${encodeURIComponent(vendor)}`,
        body,
      );
      return res.data;
    },
    // Write the PUT RESPONSE into the list cache rather than invalidating it.
    // svc rebuilds the GET-list `hasClientSecret`/`hasSigningSecret` flags from
    // an async snapshot refresh, so a refetch fired here can still answer with
    // the PRE-write flags — a just-rotated secret would flicker back to "not
    // configured" and then correct itself. The PUT response is authoritative
    // for the row it just wrote, so it is the safe thing to render.
    onSuccess: (saved) => {
      qc.setQueryData<ConnectorAppRow[]>(connectorAppsQueryKey, (prev) => {
        const rows = prev ?? [];
        const idx = rows.findIndex((r) => r.vendor === saved.vendor);
        if (idx === -1) return [...rows, saved].sort(byVendor);
        const next = rows.slice();
        next[idx] = saved;
        return next;
      });
    },
  });
}

export function useDeleteConnectorApp() {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: async (vendor: string): Promise<void> => {
      await client.delete(`/admin/connector-apps/${encodeURIComponent(vendor)}`);
    },
    // Same reasoning as the upsert: drop the row locally instead of refetching
    // a list whose snapshot may not have caught up with the delete yet.
    onSuccess: (_void, vendor) => {
      qc.setQueryData<ConnectorAppRow[]>(connectorAppsQueryKey, (prev) =>
        (prev ?? []).filter((r) => r.vendor !== vendor),
      );
    },
  });
}
