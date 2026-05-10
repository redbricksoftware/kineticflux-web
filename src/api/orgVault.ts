// web/src/api/orgVault.ts
import { OrgVaultStatusENUM } from '@kineticflux/shared-dto/dist/shared/enums';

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
