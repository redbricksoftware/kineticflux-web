import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryResult,
  type UseMutationResult,
} from '@tanstack/react-query';
import { DestinationKindENUM } from '@kineticflux/shared-dto/enums/destination-kind.enum';
import type { RunArtifactResponseDTO } from '@kineticflux/shared-dto/run-artifact/dto/run-artifact.response.dto';
import { client } from '@/api/client';
import { shownByCaller } from '@/api/shownByCaller';
import { isSafeSignedUrl, ARTIFACT_SIGNED_URL_ALLOWED_HOST_SUFFIXES } from '@/lib/isSafeSignedUrl';

// ---------------------------------------------------------------------------
// Query key factory
// ---------------------------------------------------------------------------
export const runArtifactsQueryKey = (orgId: string, flowRunId: string) =>
  ['runs', orgId, flowRunId, 'artifacts'] as const;

// ---------------------------------------------------------------------------
// useRunArtifacts — list
// ---------------------------------------------------------------------------
export interface UseRunArtifactsOptions {
  /** If provided, client-side-filters to only that vertex's artifacts. */
  vertexId?: string | null;
  /** Pass false to defer the query. Defaults to true. */
  enabled?: boolean;
}

export function useRunArtifacts(
  orgId: string,
  flowRunId: string,
  options?: UseRunArtifactsOptions,
): UseQueryResult<RunArtifactResponseDTO[], Error> {
  const enabled =
    Boolean(orgId && flowRunId) && (options?.enabled !== false);

  return useQuery({
    queryKey: runArtifactsQueryKey(orgId, flowRunId),
    queryFn: async (): Promise<RunArtifactResponseDTO[]> => {
      const res = await client.get<RunArtifactResponseDTO[]>(
        `/organizations/${orgId}/runs/${flowRunId}/artifacts`,
      );
      // Backend returns bare array (confirmed via listForRun signature).
      // Always cache the FULL unfiltered list — the cache key does NOT encode
      // vertexId, so filtering here would taint the shared entry for any other
      // caller selecting a different vertex (see web-api-auth-state.md HIGH).
      const rows: RunArtifactResponseDTO[] = Array.isArray(res.data)
        ? res.data
        : [];
      return rows;
    },
    enabled,
    staleTime: 30_000,
    // Per-vertex filtering is done ONLY in `select` (in-memory), so the cache
    // entry per (orgId, flowRunId) stays complete and every caller — regardless
    // of its vertexId — re-filters the same full list correctly.
    select: options?.vertexId
      ? (rows) => rows.filter((r) => r.vertexId === options.vertexId)
      : undefined,
  });
}

// ---------------------------------------------------------------------------
// Non-S3 destinations — helper to extract the path from destinationRef
// ---------------------------------------------------------------------------
export function getArtifactPath(artifact: RunArtifactResponseDTO): string {
  const ref = artifact.destinationRef;
  if (typeof ref['path'] === 'string') return ref['path'];
  if (typeof ref['remotePath'] === 'string') return ref['remotePath'];
  return JSON.stringify(ref);
}

export function isS3Artifact(artifact: RunArtifactResponseDTO): boolean {
  return artifact.destinationKind === DestinationKindENUM.S3;
}

// ---------------------------------------------------------------------------
// useDownloadArtifact — re-mints signed URL then opens it
// ---------------------------------------------------------------------------

/** Returned by the single-GET endpoint (GET /organizations/:orgId/artifacts/:id). */
type SingleArtifactResponse = RunArtifactResponseDTO;

export interface DownloadArtifactVars {
  orgId: string;
  runArtifactId: string;
}

/**
 * For S3 artifacts: calls the single-GET endpoint to re-mint a fresh signed
 * URL (never cached), then calls window.open.
 * For non-S3 artifacts: resolves with the path string for copy-to-clipboard.
 */
export function useDownloadArtifact(): UseMutationResult<
  { kind: 'opened' } | { kind: 'path'; path: string },
  Error,
  DownloadArtifactVars
> {
  return useMutation({
    mutationFn: async ({ orgId, runArtifactId }: DownloadArtifactVars) => {
      const res = await client.get<SingleArtifactResponse>(
        `/organizations/${orgId}/artifacts/${runArtifactId}`,
      );
      const artifact = res.data;
      if (isS3Artifact(artifact) && artifact.signedUrl) {
        // WEB-SEC-024: host-allowlisted, not just scheme-checked — a
        // compromised/misconfigured svc returning an arbitrary https host
        // must not be opened.
        if (!isSafeSignedUrl(artifact.signedUrl, ARTIFACT_SIGNED_URL_ALLOWED_HOST_SUFFIXES)) {
          throw new Error('unsafe signed URL');
        }
        window.open(artifact.signedUrl, '_blank', 'noopener,noreferrer');
        return { kind: 'opened' as const };
      }
      return { kind: 'path' as const, path: getArtifactPath(artifact) };
    },
    // No cache — every click re-mints.
  });
}

// ---------------------------------------------------------------------------
// useDeleteArtifact
// ---------------------------------------------------------------------------
export interface DeleteArtifactVars {
  orgId: string;
  runArtifactId: string;
  flowRunId: string;
}

export class ArtifactNotDeletableError extends Error {
  constructor() {
    super('ARTIFACT_NOT_DELETABLE');
    this.name = 'ArtifactNotDeletableError';
  }
}

export function useDeleteArtifact(): UseMutationResult<
  void,
  Error,
  DeleteArtifactVars
> {
  const qc = useQueryClient();

  return useMutation({
    onError: shownByCaller,
    mutationFn: async ({ orgId, runArtifactId }: DeleteArtifactVars) => {
      try {
        await client.delete(
          `/organizations/${orgId}/artifacts/${runArtifactId}`,
        );
      } catch (err: unknown) {
        // axios wraps HTTP errors; check for 405 (SFTP/LOCAL_FS not deletable)
        const status =
          (err as { response?: { status?: number } })?.response?.status;
        if (status === 405) {
          throw new ArtifactNotDeletableError();
        }
        throw err;
      }
    },
    onSuccess: (_data, { orgId, flowRunId }) => {
      void qc.invalidateQueries({ queryKey: runArtifactsQueryKey(orgId, flowRunId) });
    },
  });
}
