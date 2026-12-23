import { describe, it, expect, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import { getComponents } from '@/api/components';
import { newQueryCache } from '@/api/queryClient';
import { makeAxiosError } from '@/test/makeAxiosError';
import { useComponentManifests, useManifest } from './useComponentManifests';

const fixture: ComponentManifestDTO[] = [
  {
    componentId: 'adp.adp_api_request', vendor: 'adp', name: 'adp_api_request',
    displayName: 'ADP API Request', description: 'd', icon: 'plug',
    category: ComponentCategoryENUM.CONNECTOR, kind: ComponentKindENUM.ACTION,
    version: 1, changelog: [], inputs: [], outputs: [],
  },
];

vi.mock('@/api/components', () => ({
  getComponents: vi.fn(async () => fixture),
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: <T,>(sel: (s: {
    userPermissions: { organizationId: string | null }[];
    hasPermission: (orgId: string | null, perm: string) => boolean;
  }) => T) =>
    sel({
      userPermissions: [{ organizationId: 'org-1' }],
      hasPermission: () => false,
    }),
}));
// Mock useActiveOrgId so useManifest/useManifests see a stable orgId without
// requiring a full router + impersonation query chain.
vi.mock('@/auth/useActiveOrgId', () => ({ useActiveOrgId: () => 'org-1' }));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe('useComponentManifests', () => {
  it('fetches and caches the manifests array', async () => {
    const { result } = renderHook(() => useComponentManifests('org-1'), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(fixture));
  });

  it('keeps them after a refusal: they are the same for everybody, and a flow has no fields without them (web-924-05)', async () => {
    const qc = new QueryClient({ queryCache: newQueryCache(), defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useComponentManifests('org-1'), { wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
    await waitFor(() => expect(result.current.data).toEqual(fixture));
    vi.mocked(getComponents).mockRejectedValueOnce(makeAxiosError(404));
    await act(() => result.current.refetch());
    expect(qc.getQueryState(['components', 'org-1'])?.status).toBe('error');
    // Not `result.current`: the hook is told a moment later.
    expect(qc.getQueryData(['components', 'org-1'])).toEqual(fixture);
  });
});

describe('useManifest', () => {
  it('returns the manifest by componentId', async () => {
    const { result } = renderHook(() => useManifest('adp.adp_api_request'), { wrapper });
    await waitFor(() => expect(result.current?.componentId).toBe('adp.adp_api_request'));
  });

  it('returns undefined for unknown id', async () => {
    const { result } = renderHook(() => useManifest('nope'), { wrapper });
    await waitFor(() => expect(result.current).toBeUndefined());
  });
});
