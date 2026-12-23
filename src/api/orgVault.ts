// web/src/api/orgVault.ts
import { useQuery, useMutation, useQueryClient, useQueries } from '@tanstack/react-query';
import { OrgVaultStatusENUM, PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { client } from '@/api/client';
import { getLatestVaultOperation, VAULT_OPERATION_KEY } from '@/api/vaultOperations';
import { shownByCaller } from '@/api/shownByCaller';
import { useAuthStore } from '@/auth/authStore';
import type { OrganizationSummary } from '@/api/organizations/types';

export const VAULT_KEY = (orgId: string) => ['vault', orgId, 'status'] as const;

export interface VaultStatusView {
  status: OrgVaultStatusENUM;
  kekVersion: number | null;
  cacheState: 'cached' | 'locked';
  migrationPending: boolean;
  migrationPendingCount: number;
  pendingKekVersion: number | null;
  /**
   * Recovery share config (m-of-n) as returned by GET /vault/status. `null`
   * when the org has no recovery shares configured; VaultSettingsCard then
   * falls back to a 3/5 default for the recover wizard. Optional on the wire
   * to tolerate an older svc that predates this field (consumed with `??`).
   */
  recoveryThreshold?: number | null;
  recoveryTotalShares?: number | null;
  /** Since when there is a new token that nobody has entered yet, so that perhaps nobody has it. An older svc does not tell. */
  newTokenUnconfirmedSince?: string | null;
}

/** Its secrets cannot be read until somebody shows the token: a person has locked it, or svc does not have the key at hand. */
export const isVaultLocked = ({ status, cacheState }: VaultStatusView) =>
  status === OrgVaultStatusENUM.LOCKED || (status === OrgVaultStatusENUM.ACTIVE && cacheState === 'locked');

export interface RecoveryShareConfigInput {
  threshold: number;
  totalShares: number;
  holderHints?: string[];
}

export interface InitVaultBody {
  orgToken?: string;
  recovery?: RecoveryShareConfigInput;
}
/**
 * The body, and a random key: whoever sends the same again with the same key gets the token
 * again if the answer was lost (web-910-02). Treat the key like the token.
 */
export interface InitVaultRequest {
  body: InitVaultBody;
  retryKey: string;
}

/** 32 random bytes as base64url. */
export function newRetryKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export interface InitVaultResponse {
  orgVaultId: string;
  status: OrgVaultStatusENUM;
  kekVersion: number;
  sharesGenerated: number;
  generatedToken?: string;
  recoveryShares?: string[];
  warning?: string;
}

export interface VerifyTokenBody { orgToken: string; }
export interface VerifyTokenResponse { valid: boolean; }

export interface RotateVaultBody { currentToken: string; newToken?: string; }
export interface RotateVaultResponse {
  orgVaultId: string;
  kekVersion: number;
  rotatedAt: string;
  generatedToken?: string;
  /** Recovery shares of the new key. The earlier ones are void. */
  newShares?: string[];
  warning?: string;
}

/**
 * Body for `POST /vault/rotate/preview` — first half of the two-phase Rotate
 * (bug #34 + #36). Same fields as RotateVaultBody; the response separates
 * "secrets to save" from "irreversible work".
 */
export interface RotatePreviewBody { currentToken: string; newToken?: string; }
export interface RotatePreviewResponse {
  orgVaultId: string;
  organizationId: string;
  pendingKekVersion: number;
  /** The new token — caller MUST save this before calling /commit. */
  newToken: string;
  /** True when the server generated newToken; false when caller supplied it. */
  generatedToken: boolean;
  /** Freshly re-split recovery shares from K_derived_new. Empty when no recovery config. */
  newShares: string[];
  totalShares: number;
  threshold: number;
  holderHints: string[];
  warning: string;
}

/**
 * Body for `POST /vault/rotate/commit` — caller proves they hold BOTH tokens
 * the wizard just displayed (the existing currentToken AND the newToken from
 * preview) before the irreversible rewrap + share-metadata replacement runs.
 */
export interface RotateCommitBody { currentToken: string; newToken: string; }
export interface RotateCommitResponse {
  orgVaultId: string;
  organizationId: string;
  kekVersion: number;
  rotatedAt: string;
}

/** One of the two is enough. svc gives the new token back when only the current one was sent. */
export interface ResumeRotationBody { currentToken?: string; newToken?: string; }

export interface RecoverVaultBody { shares: string[]; newToken?: string; }
export interface RecoverVaultResponse {
  orgVaultId: string;
  status: OrgVaultStatusENUM;
  kekVersion: number;
  generatedToken?: string;
  /**
   * Freshly regenerated recovery shares — issued once and never persisted
   * server-side. Recover atomically replaces the old shares so the org
   * never enters a "no recovery shares" state. Empty when the org had no
   * recovery shares configured pre-recover.
   */
  newShares?: string[];
  warning?: string;
}

export type MigrateBody = Record<string, never>;
export interface MigrateResponse { queued: boolean; }

export interface LockResponse { status: 'LOCKED'; }

export interface RotateCommitAcceptedResponse {
  operationId: string;
}

export interface MigrateAcceptedResponse {
  operationId: string;
}

export interface AddRecoverySharesBody {
  orgToken: string;
  threshold: number;
  totalShares: number;
  holderHints?: string[];
}

export interface AddRecoverySharesResponse {
  shares: string[];
  threshold: number;
  totalShares: number;
}

/** react-query keeps what a mutation sent and got: here tokens and shares, so only while its dialog is open. */
const SECRETS_GC_TIME = 0;

export function useInitializeVault(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    gcTime: SECRETS_GC_TIME,
    onError: shownByCaller,
    mutationFn: async ({ body, retryKey }: InitVaultRequest) => {
      const res = await client.post<InitVaultResponse>(
        `/organizations/${orgId}/vault/initialize`,
        body,
        { headers: { 'Idempotency-Key': retryKey } },
      );
      return res.data;
    },
    // Also after an error: the vault may exist all the same.
    onSettled: () => qc.invalidateQueries({ queryKey: ['vault', orgId] }),
  });
}

export function useVerifyToken(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    gcTime: SECRETS_GC_TIME,
    onError: shownByCaller,
    mutationFn: async (body: VerifyTokenBody) => {
      const res = await client.post<VerifyTokenResponse>(
        `/organizations/${orgId}/vault/verify-token`,
        body,
      );
      return res.data;
    },
    onSuccess: (data) => {
      // Invalidate only when valid; an invalid attempt does not change server state.
      if (data.valid) qc.invalidateQueries({ queryKey: ['vault', orgId] });
    },
  });
}

export function useLockVault(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await client.post<LockResponse>(`/organizations/${orgId}/vault/lock`);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vault', orgId] }),
  });
}

const LONG_TIMEOUT_MS = 600_000;

export function useRotateVault(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    gcTime: SECRETS_GC_TIME,
    mutationFn: async (body: RotateVaultBody) => {
      const res = await client.post<RotateVaultResponse>(
        `/organizations/${orgId}/vault/rotate`,
        body,
        { timeout: LONG_TIMEOUT_MS },
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vault', orgId] }),
  });
}

/**
 * Phase 1 of the two-phase Rotate (bug #34 + #36). Returns the new token AND
 * the freshly re-split recovery shares so the wizard can show all secrets
 * before the irreversible rewrap runs at /commit.
 */
export function useRotateVaultPreview(orgId: string) {
  // Preview is read-mostly (it does rotate Transit + persist pending state,
  // but the rest of the vault is unchanged) — we do NOT invalidate vault
  // queries here so the wizard's success modal can show against the prior
  // status. The wizard refreshes it when the commit has ended.
  return useMutation({
    gcTime: SECRETS_GC_TIME,
    onError: shownByCaller,
    mutationFn: async (body: RotatePreviewBody) => {
      const res = await client.post<RotatePreviewResponse>(
        `/organizations/${orgId}/vault/rotate/preview`,
        body,
        { timeout: LONG_TIMEOUT_MS },
      );
      return res.data;
    },
  });
}

/**
 * Phase 2 of the two-phase Rotate (bug #34 + #36). Runs after the user has
 * explicitly confirmed they saved the new token AND every new share.
 * Returns 202 immediately; the wizard refreshes the status once it knows how it ended.
 */
export function useRotateVaultCommit(orgId: string) {
  return useMutation({
    gcTime: SECRETS_GC_TIME,
    onError: shownByCaller,
    mutationFn: async (body: RotateCommitBody) => {
      const res = await client.post<RotateCommitAcceptedResponse>(
        `/organizations/${orgId}/vault/rotate/commit`,
        body,
      );
      return res.data;
    },
  });
}

/** Gives up a rotation that was previewed but not committed: the current token and shares stay valid. */
export function useCancelRotation(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    gcTime: SECRETS_GC_TIME,
    onError: shownByCaller,
    mutationFn: async (body: { currentToken: string }) => {
      await client.post(`/organizations/${orgId}/vault/rotate/cancel`, body);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['vault', orgId] }),
  });
}

export function useResumeRotation(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    gcTime: SECRETS_GC_TIME,
    onError: shownByCaller,
    mutationFn: async (body: ResumeRotationBody) => {
      const res = await client.post<RotateVaultResponse>(
        `/organizations/${orgId}/vault/resume-rotation`,
        body,
        { timeout: LONG_TIMEOUT_MS },
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vault', orgId] }),
  });
}

export function useRecoverVault(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    gcTime: SECRETS_GC_TIME,
    onError: shownByCaller,
    mutationFn: async (body: RecoverVaultBody) => {
      const res = await client.post<RecoverVaultResponse>(
        `/organizations/${orgId}/vault/recover`,
        body,
        { timeout: LONG_TIMEOUT_MS },
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vault', orgId] }),
  });
}

export function useMigrateVault(orgId: string) {
  return useMutation({
    mutationFn: async () => {
      const res = await client.post<MigrateAcceptedResponse>(
        `/organizations/${orgId}/vault/migrate`,
        {},
      );
      return res.data;
    },
  });
}

export async function getVaultStatus(orgId: string): Promise<VaultStatusView> {
  const res = await client.get<VaultStatusView>(`/organizations/${orgId}/vault/status`);
  return res.data;
}

export function useVaultStatus(orgId: string) {
  return useQuery({
    queryKey: VAULT_KEY(orgId),
    queryFn: () => getVaultStatus(orgId),
    enabled: Boolean(orgId),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

const ORG_SUMMARY_KEY = (orgId: string) => ['organization-summary', orgId] as const;

export interface BannerOrg { orgId: string; orgName: string; }

/**
 * Aggregates vault lock state across all orgs where the current user holds a
 * member-scoped MANAGE_ORG_VAULT permission. Platform-level entries
 * (organizationId === null) are intentionally excluded — PLATFORM_ADMINs
 * manage vault via the admin panel, not the per-org lock banner (spec §8.1).
 *
 * `unfinished`: those with a rotation that nobody works on any more (web-911-06).
 */
export function useLockedOrgsForBanner(): { orgs: BannerOrg[]; unfinished: BannerOrg[]; isLoading: boolean } {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const userPermissions = useAuthStore((s) => s.userPermissions);

  // Only org-scoped MANAGE_ORG_VAULT entries qualify. Platform-level entries
  // (organizationId === null) are excluded — see spec §8.1 PLATFORM_ADMIN note.
  const candidateOrgIds = isAuthenticated
    ? Array.from(new Set(
        userPermissions
          .filter((e) => e.organizationId !== null
            && e.permissions.includes(PermissionENUM.MANAGE_ORG_VAULT))
          .map((e) => e.organizationId as string),
      ))
    : [];

  const statusQueries = useQueries({
    queries: candidateOrgIds.map((orgId) => ({
      queryKey: VAULT_KEY(orgId),
      queryFn: () => getVaultStatus(orgId),
      staleTime: 30_000,
      refetchInterval: 60_000,
      refetchOnWindowFocus: true,
    })),
  });

  const lockedOrgIds = candidateOrgIds.filter((_, i) => {
    const view = statusQueries[i]?.data;
    return view !== undefined && isVaultLocked(view);
  });

  const pendingOrgIds = candidateOrgIds.filter((orgId, i) => {
    const view = statusQueries[i]?.data;
    return view !== undefined && !lockedOrgIds.includes(orgId) && view.pendingKekVersion !== null && view.status !== OrgVaultStatusENUM.STRANDED;
  });
  const operationQueries = useQueries({
    queries: pendingOrgIds.map((orgId) => ({
      queryKey: VAULT_OPERATION_KEY(orgId),
      queryFn: () => getLatestVaultOperation(orgId),
      refetchInterval: 60_000,
    })),
  });
  const unfinishedOrgIds = pendingOrgIds.filter((_, i) => operationQueries[i]?.isSuccess && operationQueries[i].data?.status !== 'running');

  const namedOrgIds = [...lockedOrgIds, ...unfinishedOrgIds];
  const nameQueries = useQueries({
    queries: namedOrgIds.map((orgId) => ({
      queryKey: ORG_SUMMARY_KEY(orgId),
      queryFn: async () => {
        const res = await client.get<OrganizationSummary>(`/organizations/${orgId}`);
        return res.data;
      },
      staleTime: 5 * 60_000,
    })),
  });

  const named: BannerOrg[] = namedOrgIds
    .map((orgId, i) => {
      const q = nameQueries[i];
      return q?.data ? { orgId, orgName: q.data.name } : null;
    })
    .filter((x): x is BannerOrg => x !== null);

  const isLoading = statusQueries.some((q) => q.isLoading)
    || nameQueries.some((q) => q.isLoading);

  return {
    orgs: named.filter((o) => lockedOrgIds.includes(o.orgId)),
    unfinished: named.filter((o) => unfinishedOrgIds.includes(o.orgId)),
    isLoading,
  };
}

export function useAddRecoveryShares(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    gcTime: SECRETS_GC_TIME,
    onError: shownByCaller,
    mutationFn: async (body: AddRecoverySharesBody) => {
      const res = await client.post<AddRecoverySharesResponse>(
        `/organizations/${orgId}/vault/recovery-shares`,
        body,
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vault', orgId] }),
  });
}

export function useAdminLockVault(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await client.post<LockResponse>(
        `/admin/organizations/${orgId}/vault/lock`,
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vault', orgId] }),
  });
}
