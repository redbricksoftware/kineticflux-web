import {
  useInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryResult,
  type UseMutationResult,
} from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';
import type { ProServiceQuoteRead } from '@kineticflux/shared-dto/pro-service-quote/dto/pro-service-quote-read.dto';
import type { UpdateProServiceQuoteDTO } from '@kineticflux/shared-dto/pro-service-quote/dto/update-pro-service-quote.dto';
import type { QuoteStatusENUM } from '@kineticflux/shared-dto/enums/quote-status.enum';
import { proServiceQuotesApi, proServiceQuotesAdminApi } from '@/api/proServiceQuotes';

// ---------------------------------------------------------------------------
// Query key factories
// ---------------------------------------------------------------------------
export const proServiceQuotesQueryKey = (
  orgId: string | null | undefined,
  status: QuoteStatusENUM | undefined,
) => ['proServiceQuotes', orgId, status] as const;

export const proServiceQuoteDetailQueryKey = (
  orgId: string | null | undefined,
  id: string | undefined,
) => ['proServiceQuotes', orgId, 'detail', id] as const;

export const proServiceQuotesAdminQueryKey = (
  status: QuoteStatusENUM | undefined,
  orgId: string | null | undefined,
) => ['proServiceQuotes', 'admin', status, orgId] as const;

export const proServiceQuoteAdminDetailQueryKey = (id: string | undefined) =>
  ['proServiceQuotes', 'admin', 'detail', id] as const;

// ---------------------------------------------------------------------------
// Org-scoped queries
// ---------------------------------------------------------------------------
export function useProServiceQuotes(
  orgId: string | null | undefined,
  status: QuoteStatusENUM | undefined,
) {
  return useInfiniteQuery({
    queryKey: proServiceQuotesQueryKey(orgId, status),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      if (!orgId) throw new Error('useProServiceQuotes: orgId is required');
      return proServiceQuotesApi.list(orgId, { status, cursor: pageParam ?? undefined });
    },
    getNextPageParam: (last) => last.nextCursor,
    enabled: Boolean(orgId),
    refetchOnWindowFocus: true,
  });
}

export function useProServiceQuote(
  orgId: string | null | undefined,
  id: string | undefined,
): UseQueryResult<ProServiceQuoteRead, Error> {
  return useQuery({
    queryKey: proServiceQuoteDetailQueryKey(orgId, id),
    queryFn: () => {
      if (!orgId) throw new Error('useProServiceQuote: orgId is required');
      if (!id) throw new Error('useProServiceQuote: id is required');
      return proServiceQuotesApi.get(orgId, id);
    },
    enabled: Boolean(orgId && id),
  });
}

export interface PatchProServiceQuoteVars {
  orgId: string;
  id: string;
  body: UpdateProServiceQuoteDTO;
}

export function usePatchProServiceQuote(): UseMutationResult<
  ProServiceQuoteRead,
  Error,
  PatchProServiceQuoteVars
> {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ orgId, id, body }: PatchProServiceQuoteVars) =>
      proServiceQuotesApi.patch(orgId, id, body),
    onSuccess: (updated, { orgId, id }) => {
      qc.setQueryData(proServiceQuoteDetailQueryKey(orgId, id), updated);
      // Intentional broad-prefix invalidation: bust the org-scoped list + all
      // detail entries under proServiceQuotesQueryKey(orgId, *) (web-07-F7).
      void qc.invalidateQueries({
        queryKey: ['proServiceQuotes', orgId],
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Admin queries
// ---------------------------------------------------------------------------
export function useAdminProServiceQuotes(
  status: QuoteStatusENUM | undefined,
  orgId: string | null | undefined,
) {
  return useInfiniteQuery({
    queryKey: proServiceQuotesAdminQueryKey(status, orgId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      proServiceQuotesAdminApi.list({
        status,
        orgId: orgId ?? undefined,
        cursor: pageParam ?? undefined,
      }),
    getNextPageParam: (last) => last.nextCursor,
    refetchOnWindowFocus: true,
  });
}

export function useAdminProServiceQuote(
  id: string | undefined,
): UseQueryResult<ProServiceQuoteRead, Error> {
  return useQuery({
    queryKey: proServiceQuoteAdminDetailQueryKey(id),
    queryFn: () => {
      if (!id) throw new Error('useAdminProServiceQuote: id is required');
      return proServiceQuotesAdminApi.get(id);
    },
    enabled: Boolean(id),
  });
}

export interface PatchAdminProServiceQuoteVars {
  id: string;
  body: UpdateProServiceQuoteDTO;
}

export function usePatchAdminProServiceQuote(): UseMutationResult<
  ProServiceQuoteRead,
  Error,
  PatchAdminProServiceQuoteVars
> {
  const qc = useQueryClient();
  return useMutation({
    onError: shownByCaller,
    mutationFn: ({ id, body }: PatchAdminProServiceQuoteVars) =>
      proServiceQuotesAdminApi.patch(id, body),
    onSuccess: (updated, { id }) => {
      qc.setQueryData(proServiceQuoteAdminDetailQueryKey(id), updated);
      // Intentional broad-prefix invalidation: bust all admin list + detail
      // entries under proServiceQuotesAdminQueryKey (web-07-F7).
      void qc.invalidateQueries({
        queryKey: ['proServiceQuotes', 'admin'],
      });
    },
  });
}

// ---------------------------------------------------------------------------
// HTTP status extraction helper — re-exported so out-of-scope callers that
// already import from this module keep working without needing to update their
// import paths (e.g. src/pages/quotes/QuoteDetailPage.tsx).
// ---------------------------------------------------------------------------
export { httpStatusOf } from '@/lib/httpError';
