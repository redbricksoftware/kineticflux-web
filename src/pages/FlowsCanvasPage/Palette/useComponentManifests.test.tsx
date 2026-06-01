import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { ReactNode } from 'react';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentCategoryENUM, ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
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
