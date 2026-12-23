// web/src/pages/settings/VaultSettingsPage/vaultConstants.ts

// Minimum acceptable org vault token length, shared by every client-side gate
// that reasons about token strength:
//   - TokenInputWithStrengthMeter's `valid` computation (init/rotate wizards)
//   - AddRecoverySharesWizard's step-1 Continue gate
// The server performs a proper canary-verify; these client gates are UX-only.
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
