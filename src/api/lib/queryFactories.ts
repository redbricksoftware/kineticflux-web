import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
  type UseMutationOptions,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { shownByCaller } from '@/api/shownByCaller';

/**
 * Org-scoped `useQuery` wrapper that automatically sets `enabled: Boolean(orgId)`
 * (merged with any caller-provided `options.enabled`).
 */
export function useOrgQuery<TData, TError = unknown>(
  orgId: string | null | undefined,
  queryKey: QueryKey,
  queryFn: () => Promise<TData>,
  options?: Omit<UseQueryOptions<TData, TError, TData, QueryKey>, 'queryKey' | 'queryFn'>,
) {
  const { enabled = true, ...rest } = options ?? {};
  return useQuery<TData, TError, TData, QueryKey>({
    queryKey,
    queryFn,
    enabled: Boolean(orgId) && enabled,
    ...rest,
  });
}

export interface InvalidatingMutationOptions<TData, TError, TVariables>
  extends Omit<UseMutationOptions<TData, TError, TVariables>, 'mutationFn' | 'onSuccess'> {
  /** Query keys invalidated on mutation success. */
  invalidateKeys: ReadonlyArray<QueryKey>;
  /** Use the shared `shownByCaller` error handler (default: `true`). */
  useShownByCaller?: boolean;
  /** Optional extra `onSuccess` logic run after scheduling invalidations. */
  onSuccess?: (data: TData, variables: TVariables) => void | Promise<unknown>;
  /** When `true`, return the `Promise.all` of invalidations so callers stay pending until refetched. */
  awaitInvalidation?: boolean;
}

/**
 * `useMutation` wrapper that removes repetitive `useQueryClient()` + `invalidateQueries()`
 * + `onError: shownByCaller` boilerplate across API hook modules.
 */
export function useInvalidatingMutation<TData, TError = unknown, TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  options: InvalidatingMutationOptions<TData, TError, TVariables>,
) {
  const qc = useQueryClient();
  const {
    invalidateKeys,
    useShownByCaller = true,
    onSuccess,
    awaitInvalidation = false,
    onError,
    ...rest
  } = options;

  return useMutation<TData, TError, TVariables>({
    mutationFn,
    onError: onError ?? (useShownByCaller ? shownByCaller : undefined),
    onSuccess: async (data, variables) => {
      const pending = invalidateKeys.map((queryKey) => qc.invalidateQueries({ queryKey }));
      if (awaitInvalidation) {
        await Promise.all(pending);
      }
      await onSuccess?.(data, variables);
    },
    ...rest,
  });
}
