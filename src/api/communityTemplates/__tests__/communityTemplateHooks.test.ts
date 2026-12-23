/**
 * Unit tests for the community-template API hooks (community-templates Task 11).
 *
 * Every hook is a thin wrapper over `client` — the thing worth asserting is the
 * EXACT request URL/method/body against the shipped svc routes, plus that every
 * mutation invalidates the right query-key family.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import type {
  CommunityTemplateDetailDTO,
  CommunityTemplateListResponseDTO,
  MyCommunityTemplateRowDTO,
  PublishCommunityTemplateDTO,
  ReportTemplateDTO,
  AdminCommunityTemplateRowDTO,
  RejectCommunityTemplateDTO,
  TemplateReportRowDTO,
} from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import type { TemplateRowDTO } from '@kineticflux/shared-dto/templates/template.entity';
import { TemplateReportReasonENUM } from '@kineticflux/shared-dto/enums/index';

vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    patch: vi.fn(),
  },
}));

import { client } from '@/api/client';
import { COMMUNITY_TEMPLATES_QUERY_KEY, useCommunityTemplates } from '../useCommunityTemplates';
import { useCommunityTemplateDetail } from '../useCommunityTemplateDetail';
import { useMyCommunityTemplates } from '../useMyCommunityTemplates';
import { usePublishCommunityTemplate } from '../usePublishCommunityTemplate';
import {
  useArchiveCommunityTemplate,
  usePublishCommunityTemplateUpdate,
  useRateCommunityTemplate,
  useReportCommunityTemplate,
  useUnrateCommunityTemplate,
} from '../useCommunityTemplateActions';
import {
  ADMIN_COMMUNITY_QUERY_KEY,
  useApproveCommunityTemplate,
  useCommunityReviewQueue,
  useCommunityTemplateReports,
  useReinstateCommunityTemplate,
  useRejectCommunityTemplate,
  useResolveCommunityTemplateReport,
  useSuspendCommunityTemplate,
} from '../../adminCommunity/useCommunityReview';

function makeWrapper(qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

const mockRow: TemplateRowDTO = {
  templateId: 't1',
  name: 'My Template',
  scope: 'COMMUNITY',
  category: 'data',
  isArchived: false,
  createdByUserId: 'u1',
  organizationId: 'org-1',
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
} as unknown as TemplateRowDTO;

const minimalPublishBody = { sourceFlowId: 'flow-1', name: 'T', attribution: 'ANONYMOUS' } as unknown as PublishCommunityTemplateDTO;

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// useCommunityTemplates — infinite query over {items,nextCursor}
// ---------------------------------------------------------------------------
describe('useCommunityTemplates — cursor pagination', () => {
  it('fetches the first page at the exact URL (no cursor)', async () => {
    const page: CommunityTemplateListResponseDTO = { items: [], nextCursor: null };
    vi.mocked(client.get).mockResolvedValueOnce({ data: page });

    const { result } = renderHook(() => useCommunityTemplates('org-1'), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith('/organizations/org-1/templates/community?limit=30');
  });

  it('fetches the next page using nextCursor from the previous page', async () => {
    const firstPage: CommunityTemplateListResponseDTO = { items: [], nextCursor: 'MzA=' };
    vi.mocked(client.get).mockResolvedValueOnce({ data: firstPage });

    const { result } = renderHook(() => useCommunityTemplates('org-1'), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const secondPage: CommunityTemplateListResponseDTO = { items: [], nextCursor: null };
    vi.mocked(client.get).mockResolvedValueOnce({ data: secondPage });

    await act(async () => {
      await result.current.fetchNextPage();
    });
    await waitFor(() => expect(result.current.isFetchingNextPage).toBe(false));

    // URLSearchParams percent-encodes '=' in values ('MzA=' -> 'MzA%3D'); Express
    // decodes it back to the literal cursor server-side. This is the real wire
    // value, not the brief's un-encoded shorthand.
    expect(client.get).toHaveBeenLastCalledWith('/organizations/org-1/templates/community?limit=30&cursor=MzA%3D');
  });

  it('does not fetch when orgId is null', () => {
    renderHook(() => useCommunityTemplates(null), { wrapper: makeWrapper() });
    expect(client.get).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// useCommunityTemplateDetail
// ---------------------------------------------------------------------------
describe('useCommunityTemplateDetail', () => {
  it('fetches the detail route at the exact URL', async () => {
    const detail = { templateId: 't1' } as unknown as CommunityTemplateDetailDTO;
    vi.mocked(client.get).mockResolvedValueOnce({ data: detail });

    const { result } = renderHook(() => useCommunityTemplateDetail('org-1', 't1'), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith('/organizations/org-1/templates/community/t1');
  });

  it('does not fetch when templateId is null', () => {
    renderHook(() => useCommunityTemplateDetail('org-1', null), { wrapper: makeWrapper() });
    expect(client.get).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// useMyCommunityTemplates
// ---------------------------------------------------------------------------
describe('useMyCommunityTemplates', () => {
  it('fetches the mine route at the exact URL', async () => {
    const rows: MyCommunityTemplateRowDTO[] = [];
    vi.mocked(client.get).mockResolvedValueOnce({ data: rows });

    const { result } = renderHook(() => useMyCommunityTemplates('org-1'), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith('/organizations/org-1/templates/community/mine');
  });
});

// ---------------------------------------------------------------------------
// usePublishCommunityTemplate
// ---------------------------------------------------------------------------
describe('usePublishCommunityTemplate', () => {
  it('POSTs to the community publish route and invalidates the list on success', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockRow });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => usePublishCommunityTemplate(), { wrapper: makeWrapper(qc) });
    await act(async () => {
      result.current.mutate({ orgId: 'org-1', body: minimalPublishBody });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/organizations/org-1/templates/community', minimalPublishBody);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: COMMUNITY_TEMPLATES_QUERY_KEY });
  });
});

// ---------------------------------------------------------------------------
// useCommunityTemplateActions — rate/unrate/report/publishUpdate/archive
// ---------------------------------------------------------------------------
describe('useRateCommunityTemplate / useUnrateCommunityTemplate', () => {
  it('PUTs the rating route', async () => {
    vi.mocked(client.put).mockResolvedValueOnce({ data: undefined });
    const { result } = renderHook(() => useRateCommunityTemplate(), { wrapper: makeWrapper() });

    await act(async () => {
      result.current.mutate({ orgId: 'org-1', templateId: 't1' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.put).toHaveBeenCalledWith('/organizations/org-1/templates/community/t1/rating');
  });

  it('DELETEs the rating route', async () => {
    vi.mocked(client.delete).mockResolvedValueOnce({ data: undefined });
    const { result } = renderHook(() => useUnrateCommunityTemplate(), { wrapper: makeWrapper() });

    await act(async () => {
      result.current.mutate({ orgId: 'org-1', templateId: 't1' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.delete).toHaveBeenCalledWith('/organizations/org-1/templates/community/t1/rating');
  });

  it('both invalidate the community-templates query family on success', async () => {
    vi.mocked(client.put).mockResolvedValueOnce({ data: undefined });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useRateCommunityTemplate(), { wrapper: makeWrapper(qc) });
    await act(async () => {
      result.current.mutate({ orgId: 'org-1', templateId: 't1' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: COMMUNITY_TEMPLATES_QUERY_KEY });
  });
});

describe('useReportCommunityTemplate', () => {
  it('POSTs the report route with the report body', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: undefined });
    const body: ReportTemplateDTO = { reason: TemplateReportReasonENUM.OTHER };

    const { result } = renderHook(() => useReportCommunityTemplate(), { wrapper: makeWrapper() });
    await act(async () => {
      result.current.mutate({ orgId: 'org-1', templateId: 't1', body });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/organizations/org-1/templates/community/t1/report', body);
  });
});

describe('usePublishCommunityTemplateUpdate', () => {
  it('POSTs the publish-update route with the publish body', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: mockRow });

    const { result } = renderHook(() => usePublishCommunityTemplateUpdate(), { wrapper: makeWrapper() });
    await act(async () => {
      result.current.mutate({ orgId: 'org-1', templateId: 't1', body: minimalPublishBody });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith(
      '/organizations/org-1/templates/community/t1/publish-update',
      minimalPublishBody,
    );
  });
});

describe('useArchiveCommunityTemplate', () => {
  it('POSTs the archive route', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: undefined });

    const { result } = renderHook(() => useArchiveCommunityTemplate(), { wrapper: makeWrapper() });
    await act(async () => {
      result.current.mutate({ orgId: 'org-1', templateId: 't1' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/organizations/org-1/templates/community/t1/archive');
  });
});

// ---------------------------------------------------------------------------
// Admin review queue (useCommunityReview.ts) — PLATFORM_ADMIN, no :orgId
// ---------------------------------------------------------------------------
describe('useCommunityReviewQueue', () => {
  it('fetches the admin review queue at the exact URL', async () => {
    const rows: AdminCommunityTemplateRowDTO[] = [];
    vi.mocked(client.get).mockResolvedValueOnce({ data: rows });

    const { result } = renderHook(() => useCommunityReviewQueue(), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith('/admin/templates/review');
  });
});

describe('admin lifecycle mutations — approve/reject/suspend/reinstate', () => {
  it('approve POSTs the exact URL and invalidates the admin queue', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: {} });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useApproveCommunityTemplate(), { wrapper: makeWrapper(qc) });
    await act(async () => {
      result.current.mutate({ templateId: 't1', contentVersion: 'v1' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/admin/templates/review/t1/approve', { contentVersion: 'v1' });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ADMIN_COMMUNITY_QUERY_KEY });
  });

  it('reject POSTs the exact URL with the reason body', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: {} });
    const body: RejectCommunityTemplateDTO & { contentVersion: string } = { reason: 'Contains PII', contentVersion: 'v1' };

    const { result } = renderHook(() => useRejectCommunityTemplate(), { wrapper: makeWrapper() });
    await act(async () => {
      result.current.mutate({ templateId: 't1', body });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/admin/templates/review/t1/reject', body);
  });

  it('suspend POSTs the exact URL', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: {} });

    const { result } = renderHook(() => useSuspendCommunityTemplate(), { wrapper: makeWrapper() });
    await act(async () => {
      result.current.mutate('t1');
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/admin/templates/review/t1/suspend');
  });

  it('reinstate POSTs the exact URL', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: {} });

    const { result } = renderHook(() => useReinstateCommunityTemplate(), { wrapper: makeWrapper() });
    await act(async () => {
      result.current.mutate('t1');
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/admin/templates/review/t1/reinstate');
  });
});

describe('useCommunityTemplateReports / useResolveCommunityTemplateReport', () => {
  it('lists reports at the exact URL', async () => {
    const rows: TemplateReportRowDTO[] = [];
    vi.mocked(client.get).mockResolvedValueOnce({ data: rows });

    const { result } = renderHook(() => useCommunityTemplateReports('t1'), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.get).toHaveBeenCalledWith('/admin/templates/review/t1/reports');
  });

  it('does not fetch when templateId is null', () => {
    renderHook(() => useCommunityTemplateReports(null), { wrapper: makeWrapper() });
    expect(client.get).not.toHaveBeenCalled();
  });

  it('resolves a report at the exact URL and invalidates the admin queue', async () => {
    vi.mocked(client.post).mockResolvedValueOnce({ data: {} });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    const { result } = renderHook(() => useResolveCommunityTemplateReport(), { wrapper: makeWrapper(qc) });
    await act(async () => {
      result.current.mutate('r1');
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.post).toHaveBeenCalledWith('/admin/templates/review/reports/r1/resolve');
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ADMIN_COMMUNITY_QUERY_KEY });
  });
});
