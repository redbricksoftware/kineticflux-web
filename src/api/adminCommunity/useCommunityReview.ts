import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type {
  AdminCommunityTemplateRowDTO,
  RejectCommunityTemplateDTO,
  TemplateReportRowDTO,
} from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import type { Template } from '@kineticflux/shared-dto/templates/template.entity';

export const ADMIN_COMMUNITY_QUERY_KEY = ['admin-community-review'] as const;

/**
 * PLATFORM_ADMIN community-template review queue — rows needing attention:
 * PENDING_REVIEW, SUSPENDED, or a LIVE row with a staged update flagged
 * PENDING_REVIEW. Carries scanVerdict + publisher identity (admin-only).
 */
export function useCommunityReviewQueue() {
  return useQuery({
    queryKey: ADMIN_COMMUNITY_QUERY_KEY,
    queryFn: async (): Promise<AdminCommunityTemplateRowDTO[]> => {
      const res = await client.get<AdminCommunityTemplateRowDTO[]>('/admin/templates/review');
      return res.data;
    },
  });
}

/** What GET /admin/templates/review/:templateId answers (`AdminCommunityTemplateDetailDTO` in svc). */
export interface CommunityTemplateReviewDTO extends AdminCommunityTemplateRowDTO {
  /** Of the live content, like `name`. Those of an update are in `pendingMetadata`. */
  icon: string | null;
  gradient: string | null;
  /** What the catalog serves, or the content of a first publish that waits for review. */
  current: FlowGraph;
  /** An update that waits for review; its texts are in `pendingMetadata`. */
  staged: FlowGraph | null;
  /** Names the content that was sent. The approval or rejection says it back. */
  contentVersion: string;
}

/**
 * One template with the content to decide on. Read again only on `refetch`: a page
 * that changed under the reader's eyes would approve what he did not look at. So its
 * key is not under ADMIN_COMMUNITY_QUERY_KEY, and nothing of it is kept.
 */
export function useCommunityTemplateReview(templateId: string) {
  return useQuery({
    queryKey: ['admin-community-review-content', templateId],
    enabled: !!templateId,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async (): Promise<CommunityTemplateReviewDTO> => {
      const res = await client.get<CommunityTemplateReviewDTO>(
        `/admin/templates/review/${encodeURIComponent(templateId)}`,
      );
      return res.data;
    },
  });
}

/** Initial mode: PENDING_REVIEW -> LIVE. Pending-update mode: promotes the staged graph. 409 if the content is not `contentVersion`. */
export function useApproveCommunityTemplate() {
  const qc = useQueryClient();
  return useMutation<Template, AxiosError<unknown>, { templateId: string; contentVersion: string }>({
    onError: shownByCaller,
    mutationFn: async ({ templateId, contentVersion }) => {
      const res = await client.post<Template>(
        `/admin/templates/review/${encodeURIComponent(templateId)}/approve`,
        { contentVersion },
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ADMIN_COMMUNITY_QUERY_KEY });
    },
  });
}

/** Initial mode: PENDING_REVIEW -> REJECTED. Pending-update mode: discards the staged update. 409 if the content is not `contentVersion`. */
export function useRejectCommunityTemplate() {
  const qc = useQueryClient();
  return useMutation<Template, AxiosError<unknown>, { templateId: string; body: RejectCommunityTemplateDTO & { contentVersion: string } }>({
    onError: shownByCaller,
    mutationFn: async ({ templateId, body }) => {
      const res = await client.post<Template>(
        `/admin/templates/review/${encodeURIComponent(templateId)}/reject`,
        body,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ADMIN_COMMUNITY_QUERY_KEY });
    },
  });
}

/** Suspend a LIVE community template. */
export function useSuspendCommunityTemplate() {
  const qc = useQueryClient();
  return useMutation<Template, AxiosError<unknown>, string>({
    onError: shownByCaller,
    mutationFn: async (templateId) => {
      const res = await client.post<Template>(`/admin/templates/review/${encodeURIComponent(templateId)}/suspend`);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ADMIN_COMMUNITY_QUERY_KEY });
    },
  });
}

/** Reinstate a SUSPENDED community template. */
export function useReinstateCommunityTemplate() {
  const qc = useQueryClient();
  return useMutation<Template, AxiosError<unknown>, string>({
    onError: shownByCaller,
    mutationFn: async (templateId) => {
      const res = await client.post<Template>(`/admin/templates/review/${encodeURIComponent(templateId)}/reinstate`);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ADMIN_COMMUNITY_QUERY_KEY });
    },
  });
}

/** Reports filed against a single community template. */
export function useCommunityTemplateReports(templateId: string | null) {
  return useQuery({
    queryKey: [...ADMIN_COMMUNITY_QUERY_KEY, 'reports', templateId ?? 'none'],
    enabled: !!templateId,
    queryFn: async (): Promise<TemplateReportRowDTO[]> => {
      if (!templateId) throw new Error('useCommunityTemplateReports: templateId is required');
      const res = await client.get<TemplateReportRowDTO[]>(
        `/admin/templates/review/${encodeURIComponent(templateId)}/reports`,
      );
      return res.data;
    },
  });
}

/** Marks a report RESOLVED and recomputes the parent template's reportCount. */
export function useResolveCommunityTemplateReport() {
  const qc = useQueryClient();
  return useMutation<TemplateReportRowDTO, AxiosError<unknown>, string>({
    onError: shownByCaller,
    mutationFn: async (reportId) => {
      const res = await client.post<TemplateReportRowDTO>(
        `/admin/templates/review/reports/${encodeURIComponent(reportId)}/resolve`,
      );
      return res.data;
    },
    onSuccess: () => {
      // Resolving a report can flip its parent template's reportCount / open-report
      // state, so invalidate the whole family (covers the queue AND any open
      // per-template reports sub-query — partial key match cascades to both).
      void qc.invalidateQueries({ queryKey: ADMIN_COMMUNITY_QUERY_KEY });
    },
  });
}
