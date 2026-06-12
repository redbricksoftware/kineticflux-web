/**
 * Unit tests for the templates API hooks (web-08-F5).
 *
 * Critical branching to cover:
 * - useCreateTemplate: org-scoped vs platform URL selection
 * - useListTemplates: querystring construction from optional params
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type { CreateTemplateDTO } from '../types';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { useCreateTemplate } from '../useCreateTemplate';
import { useListTemplates } from '../useListTemplates';

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return createElement(QueryClientProvider, { client: qc }, children);
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// useCreateTemplate
// ---------------------------------------------------------------------------
describe('useCreateTemplate — org-vs-platform URL branch', () => {
  const mockTemplate = {
    templateId: 'tmpl-1',
    name: 'My Template',
    scope: 'ORG' as const,
    category: 'data',
    isArchived: false,
    createdByUserId: 'u1',
    organizationId: 'org-1',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };

  // Minimal valid DTO for testing — the client is mocked so DTO validation
  // doesn't run; we only care about which URL is used.
  const minimalBody = { name: 'T', sourceFlowId: 'flow-1' } as unknown as CreateTemplateDTO;

  it('uses org-scoped URL when orgId is provided', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockTemplate });

    const { result } = renderHook(() => useCreateTemplate(), { wrapper });

    await act(async () => {
      result.current.mutate({ orgId: 'org-1', body: minimalBody });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const url = vi.mocked(client.post).mock.calls[0]![0] as string;
    expect(url).toBe('/organizations/org-1/templates');
  });

  it('uses platform URL when orgId is absent', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: { ...mockTemplate, organizationId: null } });

    const { result } = renderHook(() => useCreateTemplate(), { wrapper });

    await act(async () => {
      result.current.mutate({ body: minimalBody });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const url = vi.mocked(client.post).mock.calls[0]![0] as string;
    expect(url).toBe('/templates');
  });

  it('encodes orgId in the URL path', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockTemplate });

    const { result } = renderHook(() => useCreateTemplate(), { wrapper });

    await act(async () => {
      result.current.mutate({ orgId: 'org-with-special', body: minimalBody });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const url = vi.mocked(client.post).mock.calls[0]![0] as string;
    // The org id is encoded in the path
    expect(url).toBe('/organizations/org-with-special/templates');
  });
});

// ---------------------------------------------------------------------------
// useListTemplates
// ---------------------------------------------------------------------------
describe('useListTemplates — querystring construction', () => {
  beforeEach(() => {
    vi.mocked(client.get).mockResolvedValue({ data: [] });
  });

  it('fetches /templates with no querystring when no params', async () => {
    const { result } = renderHook(() => useListTemplates(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/templates');
  });

  it('appends category param when provided', async () => {
    const { result } = renderHook(() => useListTemplates({ category: 'data' }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/templates?category=data');
  });

  it('appends scope param when provided', async () => {
    const { result } = renderHook(() => useListTemplates({ scope: 'PLATFORM' }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/templates?scope=PLATFORM');
  });

  it('stringifies boolean createdByMe param correctly', async () => {
    const { result } = renderHook(() => useListTemplates({ createdByMe: true }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/templates?createdByMe=true');
  });

  it('stringifies boolean includeArchived param correctly', async () => {
    const { result } = renderHook(() => useListTemplates({ includeArchived: false }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.get).toHaveBeenCalledWith('/templates?includeArchived=false');
  });

  it('combines multiple params in a single querystring', async () => {
    const { result } = renderHook(
      () => useListTemplates({ scope: 'ORG', category: 'flow', createdByMe: true }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const url = vi.mocked(client.get).mock.calls[0]![0] as string;
    expect(url).toContain('scope=ORG');
    expect(url).toContain('category=flow');
    expect(url).toContain('createdByMe=true');
  });

  it('omits undefined params (no stray empty-string values)', async () => {
    const { result } = renderHook(
      () => useListTemplates({ category: undefined, scope: 'ALL' }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const url = vi.mocked(client.get).mock.calls[0]![0] as string;
    expect(url).not.toContain('category=');
    expect(url).toContain('scope=ALL');
  });
});
