import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import type {
  PublishCommunityTemplateDTO,
  ReportTemplateDTO,
} from '@kineticflux/shared-dto/templates/communityTemplate.dto';
import type { TemplateRowDTO } from '@kineticflux/shared-dto/templates/template.entity';
import { COMMUNITY_TEMPLATES_QUERY_KEY } from './useCommunityTemplates';

function communityTemplateUrl(orgId: string, templateId: string, suffix: string): string {
  return `/organizations/${encodeURIComponent(orgId)}/templates/community/${encodeURIComponent(templateId)}/${suffix}`;
}

/** Thumbs-up a community template. Row existence = 👍; a repeat call is a no-op. */
export function useRateCommunityTemplate() {
  const qc = useQueryClient();
  return useMutation<void, AxiosError<unknown>, { orgId: string; templateId: string }>({
    mutationFn: async ({ orgId, templateId }) => {
      await client.put(communityTemplateUrl(orgId, templateId, 'rating'));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: COMMUNITY_TEMPLATES_QUERY_KEY });
    },
  });
}

/** Retract the caller's own thumbs-up. Idempotent. */
export function useUnrateCommunityTemplate() {
  const qc = useQueryClient();
  return useMutation<void, AxiosError<unknown>, { orgId: string; templateId: string }>({
    mutationFn: async ({ orgId, templateId }) => {
      await client.delete(communityTemplateUrl(orgId, templateId, 'rating'));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: COMMUNITY_TEMPLATES_QUERY_KEY });
    },
  });
}

/** File a report against a community template (409 on a duplicate open report). */
export function useReportCommunityTemplate() {
  const qc = useQueryClient();
  return useMutation<void, AxiosError<unknown>, { orgId: string; templateId: string; body: ReportTemplateDTO }>({
    onError: shownByCaller,
    mutationFn: async ({ orgId, templateId, body }) => {
      await client.post(communityTemplateUrl(orgId, templateId, 'report'), body);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: COMMUNITY_TEMPLATES_QUERY_KEY });
    },
  });
}

/**
 * Publish an update to an existing community template. LIVE rows stage the
 * new graph as pending (re-scanned); REJECTED rows republish in place.
 */
export function usePublishCommunityTemplateUpdate() {
  const qc = useQueryClient();
  return useMutation<
    TemplateRowDTO,
    AxiosError<unknown>,
    { orgId: string; templateId: string; body: PublishCommunityTemplateDTO }
  >({
    onError: shownByCaller,
    mutationFn: async ({ orgId, templateId, body }) => {
      const res = await client.post<TemplateRowDTO>(communityTemplateUrl(orgId, templateId, 'publish-update'), body);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: COMMUNITY_TEMPLATES_QUERY_KEY });
    },
  });
}

/** Publisher-initiated takedown (unpublish) of their own community template. Idempotent. */
export function useArchiveCommunityTemplate() {
  const qc = useQueryClient();
  return useMutation<void, AxiosError<unknown>, { orgId: string; templateId: string }>({
    mutationFn: async ({ orgId, templateId }) => {
      await client.post(communityTemplateUrl(orgId, templateId, 'archive'));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: COMMUNITY_TEMPLATES_QUERY_KEY });
    },
  });
}
