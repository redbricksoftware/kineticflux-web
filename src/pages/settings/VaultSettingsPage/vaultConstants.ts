// web/src/pages/settings/VaultSettingsPage/vaultConstants.ts

/** Every organization token is longer. It only keeps a form from sending what cannot be one. */
export const MIN_ORG_TOKEN_LENGTH = 32;

/** What svc accepts as recovery shares: [smallest, largest]. */
export interface RecoveryShareLimits {
  threshold: readonly [number, number];
  totalShares: readonly [number, number];
}
/** POST /vault/initialize (RecoveryShareConfigDTO). */
export const INIT_SHARE_LIMITS: RecoveryShareLimits = { threshold: [2, 20], totalShares: [2, 20] };
/** POST /vault/recovery-shares (AddRecoverySharesDTO). */
export const ADD_SHARE_LIMITS: RecoveryShareLimits = { threshold: [2, 10], totalShares: [3, 10] };
