// web/src/api/orgVault.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { client } from '@/api/client';

export const VAULT_KEY = (orgId: string) => ['vault', orgId, 'status'] as const;

export interface VaultStatusView {
  status: OrgVaultStatusENUM;
  kekVersion: number | null;
  cacheState: 'cached' | 'locked';
  migrationPending: boolean;
  migrationPendingCount: number;
  pendingKekVersion: number | null;
}

export interface RecoveryShareConfigInput {
  threshold: number;
  totalShares: number;
  holderHints?: string[];
}

export interface InitVaultBody {
  orgToken?: string;
  recovery?: RecoveryShareConfigInput;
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
  warning?: string;
}

export interface ResumeRotationBody { currentToken: string; newToken: string; }

export interface RecoverVaultBody { shares: string[]; newToken?: string; }
export interface RecoverVaultResponse {
  orgVaultId: string;
  status: OrgVaultStatusENUM;
  kekVersion: number;
  generatedToken?: string;
  warning?: string;
}

export type MigrateBody = Record<string, never>;
export interface MigrateResponse { queued: boolean; }

export interface LockResponse { status: 'LOCKED'; }

export function useInitializeVault(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: InitVaultBody) => {
      const res = await client.post<InitVaultResponse>(
        `/organizations/${orgId}/vault/initialize`,
        body,
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vault', orgId] }),
  });
}

export function useVerifyToken(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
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

export function useResumeRotation(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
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
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await client.post<MigrateResponse>(
        `/organizations/${orgId}/vault/migrate`,
        {},
        { timeout: LONG_TIMEOUT_MS },
      );
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vault', orgId] });
      qc.invalidateQueries({ queryKey: ['secret-refs', orgId] });
    },
  });
}

export function useVaultStatus(orgId: string) {
  return useQuery({
    queryKey: VAULT_KEY(orgId),
    queryFn: async () => {
      const res = await client.get<VaultStatusView>(`/organizations/${orgId}/vault/status`);
      return res.data;
    },
    enabled: Boolean(orgId),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}
