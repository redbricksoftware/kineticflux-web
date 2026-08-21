import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  connectorAppsQueryKey,
  useConnectorApps,
  useUpsertConnectorApp,
  useDeleteConnectorApp,
  type ConnectorAppRow,
} from '@/api/connectorApps';

const getMock = vi.fn();
const putMock = vi.fn();
const deleteMock = vi.fn();
vi.mock('@/api/client', () => ({
  client: {
    get: (...args: unknown[]) => getMock(...args),
    put: (...args: unknown[]) => putMock(...args),
    delete: (...args: unknown[]) => deleteMock(...args),
    patch: vi.fn(),
    post: vi.fn(),
  },
}));

function row(vendor: string, over: Partial<ConnectorAppRow> = {}): ConnectorAppRow {
  return {
    vendor,
    clientId: null,
    redirectUri: null,
    config: null,
    enabled: true,
    hasClientSecret: false,
    hasSigningSecret: false,
    updatedAt: null,
    updatedByUserId: null,
    ...over,
  };
}

function makeWrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
}

describe('connectorApps api', () => {
  let qc: QueryClient;
  beforeEach(() => {
    qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    getMock.mockReset();
    putMock.mockReset();
    deleteMock.mockReset();
  });

  describe('useConnectorApps', () => {
    it('GETs the admin list endpoint and returns its rows', async () => {
      getMock.mockResolvedValue({ data: [row('zendesk'), row('monday')] });
      const { result } = renderHook(() => useConnectorApps(), { wrapper: makeWrapper(qc) });
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(getMock).toHaveBeenCalledWith('/admin/connector-apps');
      expect(result.current.data?.map((r) => r.vendor)).toEqual(['zendesk', 'monday']);
    });
  });

  describe('useUpsertConnectorApp', () => {
    it('PUTs to the per-vendor path with the given body', async () => {
      putMock.mockResolvedValue({ data: row('zendesk', { hasClientSecret: true }) });
      const { result } = renderHook(() => useUpsertConnectorApp(), { wrapper: makeWrapper(qc) });
      await act(async () => {
        await result.current.mutateAsync({ vendor: 'zendesk', body: { clientId: 'abc' } });
      });
      expect(putMock).toHaveBeenCalledWith('/admin/connector-apps/zendesk', { clientId: 'abc' });
    });

    it('percent-encodes the vendor segment', async () => {
      putMock.mockResolvedValue({ data: row('a/b') });
      const { result } = renderHook(() => useUpsertConnectorApp(), { wrapper: makeWrapper(qc) });
      await act(async () => {
        await result.current.mutateAsync({ vendor: 'a/b', body: { enabled: false } });
      });
      expect(putMock).toHaveBeenCalledWith('/admin/connector-apps/a%2Fb', { enabled: false });
    });

    // The UX ruling from the svc e2e: the GET-list `has*Secret` flags are
    // rebuilt from an async snapshot refresh, so re-reading the list right
    // after a write can answer with the PRE-write flags. Writing the PUT
    // response into the cache is what keeps a just-rotated secret from
    // flickering back to "not configured".
    it('writes the PUT response into the list cache instead of refetching', async () => {
      qc.setQueryData<ConnectorAppRow[]>(connectorAppsQueryKey, [
        row('monday'),
        row('zendesk', { hasClientSecret: false }),
      ]);
      putMock.mockResolvedValue({
        data: row('zendesk', { clientId: 'abc', hasClientSecret: true }),
      });

      const { result } = renderHook(() => useUpsertConnectorApp(), { wrapper: makeWrapper(qc) });
      await act(async () => {
        await result.current.mutateAsync({
          vendor: 'zendesk',
          body: { clientId: 'abc', clientSecret: 's3cret' },
        });
      });

      const cached = qc.getQueryData<ConnectorAppRow[]>(connectorAppsQueryKey);
      expect(cached?.find((r) => r.vendor === 'zendesk')).toMatchObject({
        clientId: 'abc',
        hasClientSecret: true,
      });
      // Untouched rows survive the merge…
      expect(cached?.map((r) => r.vendor)).toEqual(['monday', 'zendesk']);
      // …and no refetch was triggered (that is the stale-flag flicker).
      expect(getMock).not.toHaveBeenCalled();
    });

    it('appends a vendor the cache did not have yet', async () => {
      qc.setQueryData<ConnectorAppRow[]>(connectorAppsQueryKey, [row('zendesk')]);
      putMock.mockResolvedValue({ data: row('monday', { clientId: 'm1' }) });

      const { result } = renderHook(() => useUpsertConnectorApp(), { wrapper: makeWrapper(qc) });
      await act(async () => {
        await result.current.mutateAsync({ vendor: 'monday', body: { clientId: 'm1' } });
      });

      expect(
        qc.getQueryData<ConnectorAppRow[]>(connectorAppsQueryKey)?.map((r) => r.vendor),
      ).toEqual(['monday', 'zendesk']);
    });

    it('leaves the cache untouched when the PUT fails', async () => {
      qc.setQueryData<ConnectorAppRow[]>(connectorAppsQueryKey, [row('zendesk')]);
      putMock.mockRejectedValue(new Error('boom'));

      const { result } = renderHook(() => useUpsertConnectorApp(), { wrapper: makeWrapper(qc) });
      await act(async () => {
        await expect(
          result.current.mutateAsync({ vendor: 'zendesk', body: { clientId: 'abc' } }),
        ).rejects.toThrow('boom');
      });

      expect(qc.getQueryData<ConnectorAppRow[]>(connectorAppsQueryKey)).toEqual([row('zendesk')]);
    });
  });

  describe('useDeleteConnectorApp', () => {
    it('DELETEs the per-vendor path and drops the row from the cache', async () => {
      qc.setQueryData<ConnectorAppRow[]>(connectorAppsQueryKey, [row('monday'), row('zendesk')]);
      deleteMock.mockResolvedValue({ status: 204 });

      const { result } = renderHook(() => useDeleteConnectorApp(), { wrapper: makeWrapper(qc) });
      await act(async () => {
        await result.current.mutateAsync('zendesk');
      });

      expect(deleteMock).toHaveBeenCalledWith('/admin/connector-apps/zendesk');
      expect(
        qc.getQueryData<ConnectorAppRow[]>(connectorAppsQueryKey)?.map((r) => r.vendor),
      ).toEqual(['monday']);
      expect(getMock).not.toHaveBeenCalled();
    });

    it('leaves the cache untouched when the DELETE fails', async () => {
      qc.setQueryData<ConnectorAppRow[]>(connectorAppsQueryKey, [row('zendesk')]);
      deleteMock.mockRejectedValue(new Error('nope'));

      const { result } = renderHook(() => useDeleteConnectorApp(), { wrapper: makeWrapper(qc) });
      await act(async () => {
        await expect(result.current.mutateAsync('zendesk')).rejects.toThrow('nope');
      });

      expect(
        qc.getQueryData<ConnectorAppRow[]>(connectorAppsQueryKey)?.map((r) => r.vendor),
      ).toEqual(['zendesk']);
    });
  });
});
